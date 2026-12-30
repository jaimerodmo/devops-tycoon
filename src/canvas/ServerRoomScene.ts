import { Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { Application, Texture } from 'pixi.js';
import type { SoundEffectId } from '../audio/index.ts';
import {
  CREW_ROLES,
  HARDWARE_BY_ID,
  ROOM_WINGS_BY_ID,
  SIMULATION_CONFIG,
} from '../data/index.ts';
import type { CrewRoleId, RoomWingId } from '../data/index.ts';
import {
  computeCampusCapacity,
  getNextPurchasableWings,
} from '../engine/index.ts';
import type {
  DeliveryStatus,
  EngineerState,
  FeedbackTone,
  GameState,
  MaintenanceFeedback,
  PendingDelivery,
  SmartTapTarget,
} from '../engine/index.ts';
import { CourierSprite } from './CourierSprite.ts';
import { DevOpsEngineerSprite } from './DevOpsEngineerSprite.ts';
import type {
  DeliveryInstallDirective,
  EngineerFxKind,
  EngineerTool,
} from './DevOpsEngineerSprite.ts';
import {
  buildDevOpsDeskSprite,
  buildIsoDeliveryCrateSprite,
  buildIsoDoorCrateSprite,
  buildIsoNetworkFirewallSprite,
  buildIsoRackCabinet5uSprite,
  buildIsoRackServerSprite,
  buildIsoTowerSprite,
  buildIsoUpsSprite,
  buildIsoWallAcSprite,
  createGreenCheckmarkBadge,
  createPillBadge,
  resolveIncidentVisualKind,
} from './hardwareSprites.ts';
import type {
  IncidentVisualKind,
  IsoMachineHandle,
  SpriteTextStyles,
} from './hardwareSprites.ts';
import {
  computeRackRoofDropPoint,
  DOOR_WALL_GY,
  drawDashedIsoDiamond,
  drawIsoBox,
  drawIsoDiamond,
  easeInOutCubic,
  findAdjacentWalkableTile,
  getActiveContainmentClusters,
  getCampusLayout,
  getReceptionSlotPosition,
  getRoomLayout,
  HALF_TILE_H,
  HALF_TILE_W,
  isColdAisleGrateTileInLayout,
  isOfficeTileInLayout,
  isoToScreen,
  isTileInCampus,
  OVERHEAD_TRAY_CONFIG,
  screenToIso,
  tileKey,
  WALL_HEIGHT,
} from './isoMath.ts';
import type { GridPoint, Point2D, RoomLayout, TacticalViewLens } from './isoMath.ts';
import {
  getEraVisualTheme,
  getThermalVisual,
  PALETTE,
  STROKE_CHUNKY,
  STROKE_HEAVY,
} from './palette.ts';
import { createMaterialTextureAtlas } from './materialTextures.ts';
import type { MaterialTextureAtlas } from './materialTextures.ts';
import {
  bakeCharacterAtlas,
  bakeHardwareAtlas,
  bakeOfficeAtlas,
  bakeRoomAtlas,
  bakeVfxAtlas,
  getOfficePropPlacements,
  PixelAtlas,
  TRAY_WIRE_COLORS,
  TRAY_WIRE_ROWS,
} from './pixelArt/index.ts';
import {
  computeElectricalBuses,
  computeThermalField,
  resolveThermalTileSpriteId,
} from './tacticalOverlay.ts';
import type { TacticalMachineSource } from './tacticalOverlay.ts';

interface OverheadTrayRoute {
  readonly points: readonly Point2D[];
  readonly segLengths: readonly number[];
  readonly totalLength: number;
  readonly wireColor: number;
}

interface TrafficParticle {
  readonly visual: Sprite | Graphics;
  progress: number;
  speed: number;
  routeIndex: number;
}

interface FxParticle {
  readonly sprite: Sprite;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  frames: readonly Texture[];
  fps: number;
  animTime: number;
}

interface CodeParticle {
  readonly sprite: Sprite;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface FloatingCheckmark {
  readonly container: Container;
  active: boolean;
  baseX: number;
  baseY: number;
  life: number;
  maxLife: number;
}

interface FloatingTextSlot {
  readonly container: Container;
  readonly bubbleSprite: Sprite;
  readonly bgFallback: Graphics;
  readonly label: Text;
  active: boolean;
  baseX: number;
  baseY: number;
  life: number;
  maxLife: number;
}

interface TacticalFlowDot {
  readonly sprite: Sprite;
  active: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  speed: number;
}

// Strict mobile GPU cap (04-ART-AUDIO-BIBLE.md §1.2): 16 traffic + 20 FX + 4 code = 40 total particles max
const MAX_TRAFFIC_PARTICLES = 16;
const MAX_FX_PARTICLES = 20;
const MAX_CODE_PARTICLES = 4;
const HEAT_WAVE_COUNT = 4;
const MAX_CHECKMARKS = 2;
const MAX_FLOATING_TEXTS = 6;
const MAX_TACTICAL_FLOW_DOTS = 10;
const MAX_UPS_BLACKOUT_BEACONS = 4;

// Dynamic walkable aisle loops computed from the active RoomLayout
function getCrewPatrolLoop(layout: RoomLayout, index: number): readonly GridPoint[] {
  const maxGx = layout.gridSize - 2;
  const maxGy = layout.gridSize - 2;
  const loops: readonly (readonly GridPoint[])[] = [
    [
      { gx: 2, gy: 2 },
      { gx: 2, gy: Math.min(4, maxGy) },
      { gx: 3, gy: Math.min(4, maxGy) },
      { gx: 3, gy: 2 },
    ],
    [
      { gx: Math.min(4, maxGx), gy: 1 },
      { gx: Math.min(6, maxGx), gy: 1 },
      { gx: Math.min(maxGx, 8), gy: 1 },
      { gx: Math.min(4, maxGx), gy: 2 },
    ],
    [
      { gx: Math.min(4, maxGx), gy: Math.min(4, maxGy) },
      { gx: Math.min(maxGx, 7), gy: Math.min(4, maxGy) },
      { gx: Math.min(maxGx, 7), gy: Math.min(5, maxGy) },
      { gx: Math.min(4, maxGx), gy: Math.min(5, maxGy) },
    ],
    [
      { gx: Math.min(4, maxGx), gy: Math.max(2, layout.officeBounds.minGy - 2) },
      { gx: Math.min(maxGx, 7), gy: Math.max(2, layout.officeBounds.minGy - 2) },
      { gx: Math.min(maxGx, 7), gy: Math.max(2, layout.officeBounds.minGy - 1) },
      { gx: Math.min(4, maxGx), gy: Math.max(2, layout.officeBounds.minGy - 1) },
    ],
  ];
  return loops[index % loops.length];
}

const CREW_SYNTHETIC_ENGINEER: EngineerState = {
  burnout: 10,
  stateId: 'fresh',
  lastManualActionTick: null,
  lockoutRemainingTicks: 0,
  microBreakCooldownRemaining: 0,
  deskRestCooldownRemaining: 0,
  activeTask: null,
};

const CREW_NOOP_REPAIR_COMPLETE = (): void => {
  // Visual-only patrol/task completion callback; authoritative state lives in engine/crew.ts
};

const MIN_ZOOM = 0.20;
const MAX_ZOOM = 3.0;
const DRAG_THRESHOLD_PX = 10;
const MIN_SCREEN_TOUCH_PX = 44;
const POP_DURATION_SEC = 0.46;
const CAMERA_FOCUS_DURATION_SEC = 0.38;
const CAMERA_SHAKE_DURATION_SEC = 0.35;

/**
 * Target entity for smooth interactive camera zoom (5U rack cabinet, floor/wall hardware unit, or DevOps Desk).
 */
export type CameraFocusTarget =
  | { readonly kind: 'rack'; readonly id: string }
  | { readonly kind: 'hardware'; readonly id: string }
  | { readonly kind: 'desk'; readonly id: 'devops_desk' };

/**
 * Pure structural signature driving PixiJS `sortableLayer` dirty-flag rebuilds.
 * Strictly EXCLUDES volatile telemetry (`temperatureC`, `cpuLoadRatio`, `dropped503Rps`,
 * `networkDroppedRps`, `rateLimitRemainingTicks`) so routine thermal/load ticks produce
 * 0 structural rebuilds.
 */
export function computeStructuralSpritesSignature(
  state: GameState,
  selectedHardwareId: string | null,
  selectedRackId: string | null,
): string {
  const rackSig = state.racks
    .map(
      (r) =>
        `${r.id}:${r.ecoModeActive ? 1 : 0}:${r.hasOperationalTor ? 1 : 0}:${r.usedU}`,
    )
    .join(',');
  const hwSig = state.hardware
    .map(
      (u) =>
        `${u.id}:${u.rackId ?? ''}:${u.status}:${u.isPoweredOn ? 1 : 0}:${u.overclockTier}:${u.turboMode ? 1 : 0}`,
    )
    .join(',');
  const delSig = state.pendingDeliveries
    .map((d) => `${d.id}:${d.status}:${d.targetRackId ?? ''}`)
    .join(',');
  const incSig = state.activeIncidents
    .map((inc) => `${inc.id}:${inc.incidentId}:${inc.targetHardwareId ?? ''}`)
    .join(',');
  return [
    selectedHardwareId ?? '',
    selectedRackId ?? '',
    state.currentEra,
    state.room.roomTier,
    state.room.roomExpansionLevel,
    (state.room.unlockedWings ?? ['wing_core']).join(','),
    state.room.ecoModeActive ? 1 : 0,
    state.room.powerZoneUnlocked ? 1 : 0,
    state.room.isBreakerTripped ? 1 : 0,
    rackSig,
    hwSig,
    delSig,
    incSig,
  ].join('|');
}

/**
 * 2.5D Isometric (2:1) CPD Server Room Scene in PixiJS 8.
 * Features dirty-flag incremental updates (zero full rebuild per tick), Era 1–4 architectural
 * evolution, 4 reactive atmospheric lighting states, Thermal/Electrical tactical overlay lenses,
 * cinematic easeInOutCubic camera focus, damped camera shake, pooled economic floating numbers,
 * and strict <= 40 pooled particles with zero per-frame allocations.
 */
export class ServerRoomScene {
  private readonly app: Application;
  private readonly onSelectHardware: (id: string | null) => void;
  private readonly onSmartMaintain: (target: SmartTapTarget) => void;
  private readonly onSelectRack: (rackId: string | null) => void;
  private readonly onStartInstallDelivery: (deliveryId: string) => void;
  private readonly onOpenPowerPanel: () => void;
  private readonly onSceneSound: (sfx: SoundEffectId) => void;
  private readonly onBuyRoomWing: (wingId: RoomWingId) => void;
  private readonly materialAtlas: MaterialTextureAtlas;
  private readonly pixelAtlas: PixelAtlas;

  private readonly root = new Container();
  private readonly bgFill = new Graphics();
  private readonly worldContainer = new Container();

  private readonly wingPlotsLayer = new Graphics();
  private readonly roomLayer = new Graphics();
  private readonly roomTileLayer = new Container();
  private readonly floorConduitLayer = new Graphics();
  private readonly containmentFloorLayer = new Container();
  private readonly wallTrayLayer = new Container();
  private readonly wallFixtureLayer = new Container();
  private readonly tacticalTileLayer = new Container();
  private readonly tacticalFloorLayer = new Graphics();
  private readonly doorLayer = new Container();
  private readonly slotHintLayer = new Container();
  private readonly cableLayer = new Graphics();
  private readonly sortableLayer = new Container();
  private containmentBackContainers: Container[] = [];
  private readonly containmentLayer = new Container();
  private readonly wingPlotBadgesLayer = new Container();
  private readonly overheadTrayLayer = new Container();
  private readonly overheadTrayMeshLayer = new Container();
  private readonly overheadPacketLayer = new Container();
  private readonly machineBadgeLayer = new Container();
  private readonly tacticalTopLayer = new Container();
  private readonly tacticalDimOverlay = new Graphics();
  private readonly tacticalBusGraphics = new Graphics();
  private readonly tacticalBadgesLayer = new Container();
  private readonly particleLayer = new Container();
  private readonly heatWavesLayer = new Container();
  private readonly overlayLayer = new Container();
  private readonly thermalOverlay = new Graphics();
  private readonly overloadFlickerOverlay = new Graphics();
  private readonly blackoutOverlay = new Graphics();
  private readonly emergencyLightOverlay = new Graphics();
  private readonly blackoutUpsBeacons: Sprite[] = [];
  private readonly roomLabelLayer = new Container();

  // Pre-allocated pixel-art electrical overload flashes, interactive cabinet glow/LED & blackout beacon (zero per-frame allocations)
  private readonly electricalPanelFlash = new Sprite();
  private readonly rackOverloadFlashes: Sprite[] = [];
  private readonly emergencyBeaconGlow = new Sprite();
  private readonly electricalPanelHoverGlow = new Graphics();
  private readonly electricalPanelLed = new Graphics();

  // Animated CPD Security Sliding Door leaves & status beacon (zero per-frame allocations)
  private readonly doorLeafLeft = new Container();
  private readonly doorLeafRight = new Container();
  private readonly doorBeaconGlow = new Graphics();
  private readonly doorBeacon = new Graphics();

  // Persistent animated pixel-art characters & staged delivery install overlays
  private readonly engineerSprite: DevOpsEngineerSprite;
  private readonly crewSprites: readonly {
    readonly roleId: CrewRoleId;
    readonly sprite: DevOpsEngineerSprite;
    readonly patrolStart: GridPoint;
  }[];
  private readonly courierSprite: CourierSprite;
  private readonly stagedInstallCrate = new Container();
  private readonly installProgressContainer = new Container();
  private readonly installProgressFill = new Graphics();
  private readonly installProgressLabel: Text;

  private readonly trafficParticles: TrafficParticle[] = [];
  private readonly fxParticles: FxParticle[] = [];
  private readonly codeParticles: CodeParticle[] = [];
  private readonly heatWaves: Sprite[] = [];
  private readonly heatWaveBasePoints: Point2D[] = [];
  private readonly checkmarks: FloatingCheckmark[] = [];
  private readonly floatingTexts: FloatingTextSlot[] = [];
  private readonly tacticalFlowDots: TacticalFlowDot[] = [];

  // Cached VFX frame texture arrays (zero per-frame lookup/allocation)
  private fxFlameFrames: Texture[] = [];
  private fxSmokeFrames: Texture[] = [];
  private fxSparkFrames: Texture[] = [];
  private fxHeatFrames: Texture[] = [];
  private fxHeatWaveFrames: Texture[] = [];
  private fxSteamFrames: Texture[] = [];
  private fxCoolFrames: Texture[] = [];
  private fxDustFrames: Texture[] = [];
  private fxStarFrames: Texture[] = [];
  private fxCodeFrames: Texture[] = [];
  private bubbleIncomeSmTex: Texture | null = null;
  private bubbleIncomeLgTex: Texture | null = null;
  private tacticalElecNodeTex: Texture | null = null;
  private deskSteamEmitClock = 0;

  private readonly spriteStyles: SpriteTextStyles;
  private readonly floatingTextStyle: TextStyle;

  private state: GameState | null = null;
  private selectedHardwareId: string | null = null;
  private selectedRackId: string | null = null;
  private viewLens: TacticalViewLens = 'normal';
  private showServerTelemetryLabels = false;
  private viewportW = 390;
  private viewportH = 844;

  // Incremental dirty-flag fingerprints (eliminating full scene rebuilds every tick)
  private lastRoomSignature = '';
  private lastSpritesSignature = '';
  private lastHeaderSignature = '';
  private roomRebuildCount = 0;
  private spritesRebuildCount = 0;
  private tacticalSources: TacticalMachineSource[] = [];
  private upsWorldPoints: Point2D[] = [];

  // Isometric camera state (pan + zoom + smooth equipment/rack focus tween + damped shake)
  private camX = 0;
  private camY = 0;
  private camZoom = 0.72;
  private defaultZoom = 0.72;
  private cameraUserMoved = false;

  private focusTarget: CameraFocusTarget | null = null;
  private debugMode = false;
  private savedCameraBeforeFocus: {
    x: number;
    y: number;
    zoom: number;
    userMoved: boolean;
  } | null = null;
  private camTweenActive = false;
  private camTweenElapsed = 0;
  private camTweenDuration = CAMERA_FOCUS_DURATION_SEC;
  private camFromX = 0;
  private camFromY = 0;
  private camFromZoom = 0.72;
  private camToX = 0;
  private camToY = 0;
  private camToZoom = 0.72;

  private shakeIntensity = 0;
  private shakeElapsed = 0;
  private shakeDuration = CAMERA_SHAKE_DURATION_SEC;
  private readonly prefersReducedMotion: boolean;

  // Multi-touch / mouse camera gesture tracking
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private dragStartScreen: { x: number; y: number } | null = null;
  private dragStartCam: { x: number; y: number } | null = null;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchMidScreen: { x: number; y: number } | null = null;
  private isDraggingGesture = false;

  // Dynamic room entities & routing anchors
  private deskHandle: IsoMachineHandle | null = null;
  private machineHandles: IsoMachineHandle[] = [];
  private machineById = new Map<string, IsoMachineHandle>();
  private doorCrateById = new Map<string, IsoMachineHandle>();
  private doorCrateTileById = new Map<string, GridPoint>();
  private deliveryDestTileById = new Map<
    string,
    { readonly gx: number; readonly gy: number; readonly isRack: boolean; readonly isWallAc: boolean }
  >();
  private blockedTiles = new Set<string>();
  private patrolTiles: GridPoint[] = [getRoomLayout(0).deskStandTile];
  private buyableWingPlots: Array<{
    readonly wingId: RoomWingId;
    readonly cost: number;
    readonly shortName: string;
    readonly originGx: number;
    readonly originGy: number;
    readonly size: number;
    readonly pillCenter: Point2D;
    readonly pillHitW: number;
    readonly pillHitH: number;
  }> = [];
  private lastUnlockedWingsKey: string | null = null;
  private lastWingPlotAffordKey = '';
  private electricalPanelPoint: Point2D = isoToScreen(1.89, -0.34, 70);
  private emergencyBeaconPoint: Point2D = isoToScreen(1.72, -0.34, 82);
  private electricalPanelHitBox: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  } = { x: 78, y: -68, w: 40, h: 58 };
  private isHoveringElectricalPanel = false;
  private electricalPanelTapFlash = 0;
  private switchPacketPoints: Point2D[] = [];
  private serverPacketTargets: Point2D[] = [];
  private overheadTrayRoutes: OverheadTrayRoute[] = [];

  // Delivery lifecycle tracking across state updates (courier drop & engineer pickup)
  private hasInitializedDeliveries = false;
  private readonly previousDeliveryStatuses = new Map<string, DeliveryStatus>();
  private readonly pendingCourierDropIds = new Set<string>();
  private readonly pickedUpDeliveryIds = new Set<string>();
  private smoothedInstallProgress = 0;
  private activeProgressDeliveryId: string | null = null;
  private prevDoorWasOpen = false;

  // Spawn pop / squash & stretch tracking across state updates
  private hasInitializedKnownEntities = false;
  private readonly knownEntityKeys = new Set<string>();
  private readonly spawnPopTimers = new Map<string, number>();

  // Floating feedback deduplication & economic/milestone juice tracking
  private hasInitializedFeedback = false;
  private lastSeenFeedbackId = 0;
  private hasInitializedJuice = false;
  private prevJuiceTick = 0;
  private prevJuiceEra = 1;
  private prevJuiceBreakerTripped = false;
  private prevJuiceCompletedContracts = 0;
  private prevJuiceMoney = 0;
  private readonly prevJuicePsuIncidentIds = new Set<string>();

  private animClock = 0;
  private visualClock = 0;
  private acEmitClock = 0;
  private smokeEmitClock = 0;
  private overloadEmitClock = 0;
  private ocHeatEmitClock = 0;
  private overloadSparkCursor = 0;
  private fxRngStep = 7;
  private destroyed = false;

  constructor(
    app: Application,
    onSelectHardware: (id: string | null) => void,
    onSmartMaintain: (target: SmartTapTarget) => void,
    onSelectRack: (rackId: string | null) => void = () => undefined,
    onStartInstallDelivery: (deliveryId: string) => void = () => undefined,
    onOpenPowerPanel: () => void = () => undefined,
    onSceneSound: (sfx: SoundEffectId) => void = () => undefined,
    onBuyRoomWing: (wingId: RoomWingId) => void = () => undefined,
  ) {
    this.app = app;
    this.onSelectHardware = onSelectHardware;
    this.onSmartMaintain = onSmartMaintain;
    this.onSelectRack = onSelectRack;
    this.onStartInstallDelivery = onStartInstallDelivery;
    this.onOpenPowerPanel = onOpenPowerPanel;
    this.onSceneSound = onSceneSound;
    this.onBuyRoomWing = onBuyRoomWing;
    this.materialAtlas = createMaterialTextureAtlas();
    this.pixelAtlas = new PixelAtlas({ pageSize: 1024, maxPages: 1 });
    bakeRoomAtlas(this.pixelAtlas);
    bakeHardwareAtlas(this.pixelAtlas);
    bakeOfficeAtlas(this.pixelAtlas);
    bakeCharacterAtlas(this.pixelAtlas);
    bakeVfxAtlas(this.pixelAtlas);
    this.pixelAtlas.flush();

    this.engineerSprite = new DevOpsEngineerSprite({
      personaId: 'engineer',
      atlas: this.pixelAtlas,
    });
    this.crewSprites = CREW_ROLES.map((role, idx) => {
      const startPts: readonly GridPoint[] = [
        { gx: 2, gy: 2 },
        { gx: 5, gy: 4 },
        { gx: 7, gy: 7 },
        { gx: 10, gy: 11 },
      ];
      const sprite = new DevOpsEngineerSprite({
        personaId: role.id,
        atlas: this.pixelAtlas,
        hoodieColor: role.hoodieColorHex,
        hoodieLightColor: role.hoodieLightColorHex,
        accentColor: role.accentColorHex,
      });
      const pt = startPts[idx % startPts.length];
      sprite.setGridPosition(pt.gx, pt.gy);
      sprite.container.visible = false;
      return { roleId: role.id, sprite, patrolStart: pt };
    });
    this.courierSprite = new CourierSprite(this.pixelAtlas);

    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const monoFamily = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

    this.floatingTextStyle = new TextStyle({
      fontFamily: monoFamily,
      fontSize: 11.5,
      fontWeight: '800',
      fill: PALETTE.pillText,
    });

    this.spriteStyles = {
      label: new TextStyle({
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: 11,
        fontWeight: '700',
        fill: PALETTE.pillText,
      }),
      mono: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fill: 0x475569,
      }),
      smallMono: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 8.5,
        fontWeight: '700',
        fill: 0x475569,
      }),
      dangerMono: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fontWeight: '700',
        fill: PALETTE.dangerSoft,
      }),
      pillMono: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fontWeight: '700',
        fill: PALETTE.pillText,
      }),
      pillDangerMono: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fontWeight: '700',
        fill: PALETTE.dangerSoft,
      }),
      acDigitalTemp: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fontWeight: '700',
        fill: PALETTE.coolingCold,
      }),
      acDigitalTurbo: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fontWeight: '700',
        fill: 0xa5f3fc,
      }),
      acDigitalOff: new TextStyle({
        fontFamily: monoFamily,
        fontSize: 9.5,
        fontWeight: '700',
        fill: 0x94a3b8,
      }),
    };

    this.installProgressLabel = new Text({
      text: '🔧 Instalando...',
      style: this.spriteStyles.pillMono,
    });

    this.sortableLayer.sortableChildren = true;
    this.sortableLayer.addChild(
      this.engineerSprite.container,
      this.courierSprite.container,
      this.stagedInstallCrate,
      ...this.crewSprites.map((c) => c.sprite.container),
    );

    this.wingPlotsLayer.eventMode = 'none';
    this.wingPlotBadgesLayer.eventMode = 'none';
    this.roomTileLayer.eventMode = 'none';
    this.floorConduitLayer.eventMode = 'none';
    this.containmentFloorLayer.eventMode = 'none';
    this.wallTrayLayer.eventMode = 'none';
    this.wallFixtureLayer.eventMode = 'none';
    this.containmentLayer.eventMode = 'none';
    this.overheadTrayLayer.eventMode = 'none';
    this.overheadTrayMeshLayer.eventMode = 'none';
    this.overheadPacketLayer.eventMode = 'none';
    this.overheadTrayLayer.addChild(
      this.overheadTrayMeshLayer,
      this.overheadPacketLayer,
    );
    this.machineBadgeLayer.eventMode = 'none';
    this.machineBadgeLayer.sortableChildren = true;
    this.tacticalTileLayer.eventMode = 'none';
    this.tacticalFloorLayer.eventMode = 'none';
    this.tacticalTopLayer.eventMode = 'none';
    this.tacticalTopLayer.addChild(
      this.tacticalDimOverlay,
      this.tacticalBusGraphics,
      this.tacticalBadgesLayer,
    );

    this.worldContainer.addChild(
      this.wingPlotsLayer,
      this.roomLayer,
      this.roomTileLayer,
      this.floorConduitLayer,
      this.containmentFloorLayer,
      this.wallTrayLayer,
      this.wallFixtureLayer,
      this.tacticalTileLayer,
      this.tacticalFloorLayer,
      this.doorLayer,
      this.slotHintLayer,
      this.cableLayer,
      this.sortableLayer,
      this.containmentLayer,
      this.overheadTrayLayer,
      this.machineBadgeLayer,
      this.tacticalTopLayer,
      this.particleLayer,
      this.heatWavesLayer,
      this.overlayLayer,
      this.roomLabelLayer,
      this.wingPlotBadgesLayer,
    );

    this.overloadFlickerOverlay.visible = false;
    this.blackoutOverlay.visible = false;
    this.emergencyLightOverlay.visible = false;
    this.root.addChild(
      this.bgFill,
      this.worldContainer,
      this.thermalOverlay,
      this.overloadFlickerOverlay,
      this.blackoutOverlay,
      this.emergencyLightOverlay,
    );
    this.app.stage.addChild(this.root);

    this.viewportW = Math.max(1, app.renderer.width);
    this.viewportH = Math.max(1, app.renderer.height);

    this.initAnimatedDoorAndInstallOverlays();
    this.initPools();
    this.resetCamera();
    this.bindCameraEvents();
    this.app.ticker.add(this.handleTick);
  }

  private initAnimatedDoorAndInstallOverlays(): void {
    // 1. High-Security Double Sliding CPD Door aligned strictly to Back-Left Wall plane (gx = -0.5)
    // Uses isometric shear (skew.y = atan(-0.5)) so leaves retract smoothly along the exact wall slope
    // with zero stencil overhead and zero per-frame allocations.
    const doorRight = isoToScreen(-0.5, DOOR_WALL_GY - 0.65);
    const doorLeft = isoToScreen(-0.5, DOOR_WALL_GY + 0.65);
    const midX = (doorLeft.x + doorRight.x) / 2;
    const midY = (doorLeft.y + doorRight.y) / 2;
    const doorH = 74;
    const wallSlopeAngle = Math.atan(-0.5);
    const leafW = Math.hypot(midX - doorRight.x, midY - doorRight.y);

    const drawSecurityLeaf = (
      g: Graphics,
      dir: 1 | -1,
      baseColor: number,
      panelInsetColor: number,
    ): void => {
      const xAt = (u: number): number => dir * u * leafW;
      const rectUV = (
        u0: number,
        y0: number,
        u1: number,
        y1: number,
      ): Graphics => {
        const minX = Math.min(xAt(u0), xAt(u1));
        const w = Math.abs(xAt(u1) - xAt(u0));
        return g.rect(minX, y0, w, y1 - y0);
      };

      // Main slate metallic door leaf
      rectUV(0, -doorH, 1, 0)
        .fill({ color: baseColor })
        .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });

      // Subtle beveled upper metallic panel
      rectUV(0.08, -doorH + 5, 0.88, -25)
        .fill({ color: panelInsetColor })
        .stroke({ color: 0x334155, width: 1.2 });
      // Top & jamb inner specular bevel
      g.moveTo(xAt(0.1), -doorH + 6.2)
        .lineTo(xAt(0.86), -doorH + 6.2)
        .stroke({ color: 0x8ea3bc, width: 1.15, alpha: 0.68 });
      // Lower shadow bevel on upper panel
      g.moveTo(xAt(0.1), -26.2)
        .lineTo(xAt(0.86), -26.2)
        .stroke({ color: 0x1e293b, width: 1.15, alpha: 0.72 });

      // Lower reinforced armored kickplate
      rectUV(0.08, -22, 0.88, -3.5)
        .fill({ color: 0x3f4e64 })
        .stroke({ color: 0x1e293b, width: 1.3 });
      g.moveTo(xAt(0.13), -15.5)
        .lineTo(xAt(0.83), -15.5)
        .moveTo(xAt(0.13), -10.5)
        .lineTo(xAt(0.83), -10.5)
        .stroke({ color: 0x2a364a, width: 1.25, alpha: 0.9 });
      g.moveTo(xAt(0.1), -20.8)
        .lineTo(xAt(0.86), -20.8)
        .stroke({ color: 0x64748b, width: 1.0, alpha: 0.55 });

      // Narrow vertical cyan-tinted security glass window (one per leaf, recessed for depth)
      rectUV(0.28, -64, 0.68, -28)
        .fill({ color: 0x1e293b })
        .stroke({ color: PALETTE.outline, width: 1.8 });
      // Deep shadowed interior glass backing
      rectUV(0.33, -61.8, 0.63, -30.2).fill({ color: 0x0b2c44 });
      // Luminous cyan-tinted glass mid tone
      rectUV(0.35, -59.2, 0.62, -31.2).fill({ color: 0x0284c7, alpha: 0.58 });
      // Recessed top glass shadow cast by armored frame
      rectUV(0.33, -61.8, 0.63, -57.2).fill({ color: 0x061a2b, alpha: 0.78 });
      // Crisp diagonal glass glare streaks for depth
      g.poly([
        xAt(0.37),
        -49,
        xAt(0.58),
        -57,
        xAt(0.61),
        -53.5,
        xAt(0.37),
        -45,
      ]).fill({ color: 0x7dd3fc, alpha: 0.48 });
      g.poly([
        xAt(0.37),
        -41.5,
        xAt(0.55),
        -48.5,
        xAt(0.57),
        -46.5,
        xAt(0.37),
        -39.2,
      ]).fill({ color: 0xe0f2fe, alpha: 0.36 });
      // Lower cyan rim bounce inside window sill
      rectUV(0.35, -32.2, 0.61, -30.4).fill({ color: 0x38bdf8, alpha: 0.42 });

      // Flush recessed vertical handle slot near center seam
      rectUV(0.75, -45, 0.85, -32)
        .fill({ color: 0x0f172a })
        .stroke({ color: 0x334155, width: 1 });
      g.moveTo(xAt(0.8), -43)
        .lineTo(xAt(0.8), -34)
        .stroke({ color: 0x94a3b8, width: 1.4 });

      // Center vertical rubber security gasket seal
      rectUV(0.91, -doorH + 1.5, 1.0, -1.5).fill({ color: 0x1e293b });
    };

    // Right leaf anchored at doorRight (retracts cleanly along wall plane toward doorRight)
    this.doorLeafRight.position.set(doorRight.x, doorRight.y);
    this.doorLeafRight.skew.y = wallSlopeAngle;
    const rightG = new Graphics();
    drawSecurityLeaf(rightG, -1, 0x5c6e85, 0x677b94);
    this.doorLeafRight.addChild(rightG);

    // Left leaf anchored at doorLeft (retracts cleanly along wall plane toward doorLeft)
    this.doorLeafLeft.position.set(doorLeft.x, doorLeft.y);
    this.doorLeafLeft.skew.y = wallSlopeAngle;
    const leftG = new Graphics();
    drawSecurityLeaf(leftG, 1, 0x53657c, 0x5d7089);
    this.doorLeafLeft.addChild(leftG);

    // Static 3D industrial jambs + overhead lintel housing rendered ABOVE the sliding leaves
    // so retracted leaves tuck neatly into the wall frame & sliding rail!
    const frameG = new Graphics();
    const jambDepthGx = -0.41;
    const lintelDepthGx = -0.37;
    const lintelTopH = doorH + 12;

    const drawWallJamb = (
      gyOuter: number,
      gyInner: number,
      sideReturnGy: number,
    ): void => {
      const bSideTop = isoToScreen(-0.5, sideReturnGy, doorH);
      const bSideBot = isoToScreen(-0.5, sideReturnGy, 0);
      const fSideTop = isoToScreen(jambDepthGx, sideReturnGy, doorH);
      const fSideBot = isoToScreen(jambDepthGx, sideReturnGy, 0);
      const fOutTop = isoToScreen(jambDepthGx, gyOuter, doorH);
      const fOutBot = isoToScreen(jambDepthGx, gyOuter, 0);
      const fInTop = isoToScreen(jambDepthGx, gyInner, doorH);
      const fInBot = isoToScreen(jambDepthGx, gyInner, 0);

      // Visible +gy depth return onto wall/recess
      frameG
        .poly([
          bSideTop.x,
          bSideTop.y,
          fSideTop.x,
          fSideTop.y,
          fSideBot.x,
          fSideBot.y,
          bSideBot.x,
          bSideBot.y,
        ])
        .fill({ color: 0x263244 })
        .stroke({ color: PALETTE.outline, width: 1.8 });
      // Front face of jamb pillar
      frameG
        .poly([
          fOutTop.x,
          fOutTop.y,
          fInTop.x,
          fInTop.y,
          fInBot.x,
          fInBot.y,
          fOutBot.x,
          fOutBot.y,
        ])
        .fill({ color: 0x3b4a62 })
        .stroke({ color: PALETTE.outline, width: 2.1 });
    };

    // Left & right armored jamb pillars framing the sliding leaves
    drawWallJamb(DOOR_WALL_GY + 0.74, DOOR_WALL_GY + 0.62, DOOR_WALL_GY + 0.74);
    drawWallJamb(DOOR_WALL_GY - 0.74, DOOR_WALL_GY - 0.62, DOOR_WALL_GY - 0.62);

    // 3D Industrial Overhead Lintel Header
    const gyL = DOOR_WALL_GY + 0.76;
    const gyR = DOOR_WALL_GY - 0.76;
    const lBackLTop = isoToScreen(-0.5, gyL, lintelTopH);
    const lBackRTop = isoToScreen(-0.5, gyR, lintelTopH);
    const lFrontLTop = isoToScreen(lintelDepthGx, gyL, lintelTopH);
    const lFrontRTop = isoToScreen(lintelDepthGx, gyR, lintelTopH);
    const lFrontLBot = isoToScreen(lintelDepthGx, gyL, doorH - 1);
    const lFrontRBot = isoToScreen(lintelDepthGx, gyR, doorH - 1);
    const lBackLBot = isoToScreen(-0.5, gyL, doorH - 1);

    // Soft cast shadow under lintel onto upper edge of doors
    frameG
      .poly([
        lFrontRBot.x,
        lFrontRBot.y,
        lFrontLBot.x,
        lFrontLBot.y,
        lFrontLBot.x,
        lFrontLBot.y + 4,
        lFrontRBot.x,
        lFrontRBot.y + 4,
      ])
      .fill({ color: PALETTE.outline, alpha: 0.3 });
    // Left return cap of lintel
    frameG
      .poly([
        lBackLTop.x,
        lBackLTop.y,
        lFrontLTop.x,
        lFrontLTop.y,
        lFrontLBot.x,
        lFrontLBot.y,
        lBackLBot.x,
        lBackLBot.y,
      ])
      .fill({ color: 0x1e293b })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Main front metallic fascia of industrial lintel
    frameG
      .poly([
        lFrontRTop.x,
        lFrontRTop.y,
        lFrontLTop.x,
        lFrontLTop.y,
        lFrontLBot.x,
        lFrontLBot.y,
        lFrontRBot.x,
        lFrontRBot.y,
      ])
      .fill({ color: 0x334155 })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    // Top lit metallic crown bevel
    frameG
      .poly([
        lBackRTop.x,
        lBackRTop.y,
        lBackLTop.x,
        lBackLTop.y,
        lFrontLTop.x,
        lFrontLTop.y,
        lFrontRTop.x,
        lFrontRTop.y,
      ])
      .fill({ color: 0x64748b })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Subtle dark sliding track rail seam along lower fascia edge
    frameG
      .moveTo(lFrontRBot.x - 3, lFrontRBot.y - 1.5)
      .lineTo(lFrontLBot.x + 3, lFrontLBot.y - 1.5)
      .stroke({ color: 0x0f172a, width: 2.2 });

    // Recessed central status-light bezel on the industrial lintel front face
    const beaconPos = isoToScreen(lintelDepthGx, DOOR_WALL_GY, doorH + 5.6);
    const bezelRTop = isoToScreen(lintelDepthGx, DOOR_WALL_GY - 0.24, doorH + 8.6);
    const bezelLTop = isoToScreen(lintelDepthGx, DOOR_WALL_GY + 0.24, doorH + 8.6);
    const bezelLBot = isoToScreen(lintelDepthGx, DOOR_WALL_GY + 0.24, doorH + 2.6);
    const bezelRBot = isoToScreen(lintelDepthGx, DOOR_WALL_GY - 0.24, doorH + 2.6);
    frameG
      .poly([
        bezelRTop.x,
        bezelRTop.y,
        bezelLTop.x,
        bezelLTop.y,
        bezelLBot.x,
        bezelLBot.y,
        bezelRBot.x,
        bezelRBot.y,
      ])
      .fill({ color: 0x0f172a })
      .stroke({ color: 0x64748b, width: 1.1 });

    // Overhead status light glow & pill bar aligned to lintel plane
    this.doorBeaconGlow.position.set(beaconPos.x, beaconPos.y);
    this.doorBeaconGlow.skew.y = wallSlopeAngle;
    this.doorBeaconGlow
      .roundRect(-11, -5.5, 22, 11, 5)
      .fill({ color: 0xffffff, alpha: 0.34 });
    this.doorBeaconGlow.tint = PALETTE.ledGreen;

    this.doorBeacon.position.set(beaconPos.x, beaconPos.y);
    this.doorBeacon.skew.y = wallSlopeAngle;
    this.doorBeacon
      .roundRect(-7.5, -2.3, 15, 4.6, 2.2)
      .fill({ color: 0xffffff })
      .stroke({ color: PALETTE.outline, width: 1.3 });
    this.doorBeacon.tint = PALETTE.ledGreen;

    this.doorLayer.addChild(
      this.doorLeafRight,
      this.doorLeafLeft,
      frameG,
      this.doorBeaconGlow,
      this.doorBeacon,
    );

    // 2. Pre-allocated staged cardboard crate placed beside destination during INSTALLING
    const crateG = new Graphics();
    drawIsoDiamond(crateG, 1, 2, 16, 8).fill({
      color: PALETTE.outline,
      alpha: 0.26,
    });
    drawIsoBox({
      g: crateG,
      cx: 0,
      cy: 0,
      halfW: 14,
      halfH: 7,
      height: 17,
      topColor: PALETTE.parcelTop,
      leftColor: PALETTE.parcelLeft,
      rightColor: PALETTE.parcelRight,
      outlineColor: PALETTE.outline,
      strokeWidth: 2.2,
    });
    crateG
      .moveTo(-7, -17 - 3.5)
      .lineTo(7, -17 + 3.5)
      .stroke({ color: PALETTE.parcelTape, width: 2.8 });
    this.stagedInstallCrate.addChild(crateG);
    this.stagedInstallCrate.visible = false;

    // 3. Pre-allocated chunky installation progress bar shown above destination while wrenching
    const barW = 72;
    const barH = 10;
    const barBg = new Graphics();
    barBg
      .roundRect(-barW / 2 - 4, -22, barW + 8, 34, 9)
      .fill({ color: PALETTE.pillBg, alpha: 0.94 })
      .stroke({ color: PALETTE.powerBright, width: 2.2 });
    barBg
      .roundRect(-barW / 2, -2, barW, barH, 4)
      .fill({ color: 0x1e293b })
      .stroke({ color: PALETTE.outline, width: 1.6 });

    this.installProgressFill.position.set(-barW / 2 + 1.5, -0.5);
    this.installProgressFill
      .roundRect(0, 0, barW - 3, barH - 3, 3)
      .fill({ color: PALETTE.ledGreen });

    this.installProgressLabel.anchor.set(0.5, 0.5);
    this.installProgressLabel.position.set(0, -12);

    this.installProgressContainer.addChild(
      barBg,
      this.installProgressFill,
      this.installProgressLabel,
    );
    this.installProgressContainer.visible = false;
    this.overlayLayer.addChild(this.installProgressContainer);
  }

  private updateDoorAnimation(openProgress: number): void {
    const clamped = Math.max(0, Math.min(1, openProgress));
    const leafScale = Math.max(0.05, 1 - clamped * 0.95);
    this.doorLeafLeft.scale.set(leafScale, 1);
    this.doorLeafRight.scale.set(leafScale, 1);
    if (clamped > 0.05) {
      const flash = Math.sin(this.animClock * 13) > 0;
      this.doorBeacon.tint = flash ? PALETTE.powerBright : 0x78350f;
      this.doorBeaconGlow.tint = PALETTE.powerBright;
      this.doorBeaconGlow.alpha = flash ? 0.9 : 0.18;
    } else {
      this.doorBeacon.tint = PALETTE.ledGreen;
      this.doorBeaconGlow.tint = PALETTE.ledGreen;
      this.doorBeaconGlow.alpha = 0.45;
    }
  }

  private initPools(): void {
    const collectTex = (ids: readonly string[]): Texture[] => {
      const out: Texture[] = [];
      for (const id of ids) {
        const tex = this.pixelAtlas.getTexture(id);
        if (tex) out.push(tex);
      }
      return out;
    };

    this.fxFlameFrames = collectTex([
      'fx:flame_0',
      'fx:flame_1',
      'fx:flame_2',
      'fx:flame_3',
    ]);
    this.fxSmokeFrames = collectTex(['fx:smoke_0', 'fx:smoke_1', 'fx:smoke_2']);
    this.fxSparkFrames = collectTex(['fx:spark_0', 'fx:spark_1']);
    this.fxHeatFrames = collectTex(['fx:heat_0', 'fx:heat_1']);
    this.fxHeatWaveFrames = collectTex(['fx:heat_wave_0', 'fx:heat_wave_1']);
    this.fxSteamFrames = collectTex(['fx:steam_0', 'fx:steam_1']);
    this.fxCoolFrames = collectTex(['fx:cool_0', 'fx:cool_1']);
    this.fxDustFrames = collectTex(['fx:dust_0', 'fx:dust_1']);
    this.fxStarFrames = collectTex(['fx:star_0']);
    this.fxCodeFrames = collectTex(['fx:code_0', 'fx:code_1']);
    this.bubbleIncomeSmTex = this.pixelAtlas.getTexture('bubble:income_sm');
    this.bubbleIncomeLgTex = this.pixelAtlas.getTexture('bubble:income_lg');
    this.tacticalElecNodeTex = this.pixelAtlas.getTexture('tactical:elec_node');

    // 1. Pooled 2x2px wire micro-pulse packets (baked in PixelAtlas)
    const packetTex = this.pixelAtlas.getTexture('packet:white');
    for (let i = 0; i < MAX_TRAFFIC_PARTICLES; i++) {
      let visual: Sprite | Graphics;
      if (packetTex) {
        const sp = new Sprite(packetTex);
        sp.anchor.set(0.5, 0.5);
        visual = sp;
      } else {
        const g = new Graphics();
        g.rect(-1, -1, 2, 2).fill({ color: 0xffffff });
        visual = g;
      }
      visual.visible = false;
      this.overheadPacketLayer.addChild(visual);
      this.trafficParticles.push({
        visual,
        progress: (i / MAX_TRAFFIC_PARTICLES) % 1,
        speed: 0.24 + (i % 5) * 0.04,
        routeIndex: i,
      });
    }

    // 2. Pooled pixel-art FX sprites (flames, smoke, sparks, OC heat, steam, cool mist, dust, stars)
    // Strictly pre-allocated: ZERO Graphics redraws or allocations inside ticker!
    for (let i = 0; i < MAX_FX_PARTICLES; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5, 0.5);
      sprite.visible = false;
      this.particleLayer.addChild(sprite);
      this.fxParticles.push({
        sprite,
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        startScale: 1,
        endScale: 0.4,
        frames: this.fxDustFrames,
        fps: 8,
        animTime: 0,
      });
    }

    // 2b. Pooled pixel binary code glyphs ('0' / '1') emitted when working on laptop / Debug Desk
    for (let i = 0; i < MAX_CODE_PARTICLES; i++) {
      const tex = this.fxCodeFrames[i % Math.max(1, this.fxCodeFrames.length)];
      const sprite = new Sprite(tex);
      sprite.anchor.set(0.5, 0.5);
      sprite.visible = false;
      this.particleLayer.addChild(sprite);
      this.codeParticles.push({
        sprite,
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.72,
      });
    }

    // 3. Pre-allocated pixel heat shimmer strips for >= 36°C rooms (zero bezier Graphics)
    const waveTiles: readonly GridPoint[] = [
      { gx: 5, gy: 3 },
      { gx: 7, gy: 3 },
      { gx: 6, gy: 6 },
      { gx: 8, gy: 6 },
    ];
    for (let i = 0; i < HEAT_WAVE_COUNT; i++) {
      const tex = this.fxHeatWaveFrames[i % Math.max(1, this.fxHeatWaveFrames.length)];
      const wave = new Sprite(tex);
      wave.anchor.set(0.5, 0.9);
      const basePt = isoToScreen(
        waveTiles[i % waveTiles.length].gx,
        waveTiles[i % waveTiles.length].gy,
        56,
      );
      this.heatWaveBasePoints.push(basePt);
      wave.position.set(Math.round(basePt.x), Math.round(basePt.y));
      wave.visible = false;
      this.heatWavesLayer.addChild(wave);
      this.heatWaves.push(wave);
    }

    // 4. Pre-allocated pixel-art green checkmark speech bubbles shown upon repair completion
    for (let i = 0; i < MAX_CHECKMARKS; i++) {
      const container = createGreenCheckmarkBadge(this.pixelAtlas);
      this.overlayLayer.addChild(container);
      this.checkmarks.push({
        container,
        active: false,
        baseX: 0,
        baseY: 0,
        life: 0,
        maxLife: 1.05,
      });
    }

    // 5. Pre-allocated diegetic pixel speech bubbles (#F8FAFC + 1px #18222D + bottom pointer)
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const container = new Container();
      const bubbleSprite = new Sprite(this.bubbleIncomeSmTex ?? undefined);
      bubbleSprite.anchor.set(0.5, 0.92);
      const bgFallback = new Graphics();
      bgFallback.visible = !this.bubbleIncomeSmTex;
      const label = new Text({
        text: '',
        style: this.floatingTextStyle,
      });
      label.anchor.set(0.5, 0.5);
      label.position.set(0, -12);
      container.addChild(bubbleSprite, bgFallback, label);
      container.visible = false;
      this.overlayLayer.addChild(container);
      this.floatingTexts.push({
        container,
        bubbleSprite,
        bgFallback,
        label,
        active: false,
        baseX: 0,
        baseY: 0,
        life: 0,
        maxLife: 1.85,
      });
    }

    // 6. Pre-allocated pixel-art electrical arc bursts (wall breaker panel + up to 8 racks)
    const arcTex = this.pixelAtlas.getTexture('fx:arc_burst');
    if (arcTex) {
      this.electricalPanelFlash.texture = arcTex;
    }
    this.electricalPanelFlash.anchor.set(0.5, 0.5);
    this.electricalPanelFlash.visible = false;
    this.overlayLayer.addChild(this.electricalPanelFlash);

    for (let i = 0; i < 8; i++) {
      const flash = new Sprite(arcTex ?? undefined);
      flash.anchor.set(0.5, 0.5);
      flash.visible = false;
      this.overlayLayer.addChild(flash);
      this.rackOverloadFlashes.push(flash);
    }

    // 7. Pre-allocated pixel-art red emergency beacon halo (on electrical cabinet during blackout)
    const redBeaconTex = this.pixelAtlas.getTexture('fx:beacon_red');
    if (redBeaconTex) {
      this.emergencyBeaconGlow.texture = redBeaconTex;
    }
    this.emergencyBeaconGlow.anchor.set(0.5, 0.5);
    this.emergencyBeaconGlow.visible = false;
    this.overlayLayer.addChild(this.emergencyBeaconGlow);

    // 8. Pre-allocated wall electrical cabinet hover/tap highlight & live status LED
    this.electricalPanelHoverGlow.alpha = 0;
    this.doorLayer.addChild(this.electricalPanelHoverGlow);

    this.electricalPanelLed
      .rect(-2, -2, 4, 4)
      .fill({ color: 0xffffff })
      .stroke({ color: PALETTE.outline, width: 1 });
    this.electricalPanelLed.tint = PALETTE.ledGreen;
    this.doorLayer.addChild(this.electricalPanelLed);

    // 9. Pre-allocated pooled pixel tactical flow dots (Thermal airflow & Electrical bus current)
    const flowDotTex = this.pixelAtlas.getTexture('tactical:flow_dot');
    for (let i = 0; i < MAX_TACTICAL_FLOW_DOTS; i++) {
      const sprite = new Sprite(flowDotTex ?? undefined);
      sprite.anchor.set(0.5, 0.5);
      sprite.visible = false;
      this.tacticalTopLayer.addChild(sprite);
      this.tacticalFlowDots.push({
        sprite,
        active: false,
        fromX: 0,
        fromY: 0,
        toX: 0,
        toY: 0,
        progress: (i / MAX_TACTICAL_FLOW_DOTS) % 1,
        speed: 0.52 + (i % 3) * 0.12,
      });
    }

    // 10. Pre-allocated pixel amber SAI beacons shining above blackout overlay over yellow generators
    const amberBeaconTex = this.pixelAtlas.getTexture('fx:beacon_amber');
    for (let i = 0; i < MAX_UPS_BLACKOUT_BEACONS; i++) {
      const beacon = new Sprite(amberBeaconTex ?? undefined);
      beacon.anchor.set(0.5, 0.5);
      beacon.visible = false;
      this.root.addChild(beacon);
      this.blackoutUpsBeacons.push(beacon);
    }
  }

  private nextPseudoRand(): number {
    this.fxRngStep = (this.fxRngStep * 1664525 + 1013904223) >>> 0;
    return this.fxRngStep / 0xffffffff;
  }

  private spawnFxParticle(config: {
    readonly x: number;
    readonly y: number;
    readonly vx: number;
    readonly vy: number;
    readonly tint?: number;
    readonly maxLife: number;
    readonly startScale: number;
    readonly endScale: number;
    readonly shape?: 'dot' | 'spark' | 'puff' | 'star' | 'flame' | 'smoke' | 'heat' | 'steam' | 'cool' | 'dust';
  }): void {
    const slot = this.fxParticles.find((p) => !p.active);
    if (!slot) return;
    const shape = config.shape ?? 'dot';
    let frames: Texture[] = this.fxDustFrames;
    let fps = 8;
    if (shape === 'flame') {
      frames = this.fxFlameFrames;
      fps = 10;
    } else if (shape === 'smoke' || shape === 'puff') {
      frames = this.fxSmokeFrames;
      fps = 5;
    } else if (shape === 'spark') {
      frames = this.fxSparkFrames;
      fps = 14;
    } else if (shape === 'heat') {
      frames = this.fxHeatFrames;
      fps = 7;
    } else if (shape === 'steam') {
      frames = this.fxSteamFrames;
      fps = 5;
    } else if (shape === 'cool') {
      frames = this.fxCoolFrames;
      fps = 7;
    } else if (shape === 'star') {
      frames = this.fxStarFrames;
      fps = 6;
    } else if (shape === 'dot' || shape === 'dust') {
      frames = this.fxDustFrames;
      fps = 6;
    }

    slot.frames = frames;
    slot.fps = fps;
    slot.animTime = 0;
    if (frames.length > 0) {
      slot.sprite.texture = frames[0];
    }
    slot.active = true;
    slot.x = config.x;
    slot.y = config.y;
    slot.vx = config.vx;
    slot.vy = config.vy;
    slot.life = 0;
    slot.maxLife = config.maxLife;
    slot.startScale = config.startScale;
    slot.endScale = config.endScale;
    slot.sprite.tint = shape === 'flame' || shape === 'smoke' || shape === 'spark' || shape === 'heat' || shape === 'steam' || shape === 'cool'
      ? 0xffffff
      : (config.tint ?? 0xffffff);
    slot.sprite.position.set(Math.round(slot.x), Math.round(slot.y));
    slot.sprite.scale.set(slot.startScale);
    slot.sprite.alpha = shape === 'steam' ? 0.85 : 0.96;
    slot.sprite.visible = true;
  }

  private spawnCodeParticle(x: number, y: number): void {
    const slot = this.codeParticles.find((p) => !p.active);
    if (!slot) return;
    if (this.fxCodeFrames.length > 0) {
      slot.sprite.texture =
        this.fxCodeFrames[Math.floor(this.nextPseudoRand() * this.fxCodeFrames.length)];
    }
    slot.active = true;
    slot.x = x + (this.nextPseudoRand() - 0.5) * 14;
    slot.y = y + (this.nextPseudoRand() - 0.5) * 6;
    slot.vx = (this.nextPseudoRand() - 0.5) * 14;
    slot.vy = -22 - this.nextPseudoRand() * 14;
    slot.life = 0;
    slot.maxLife = 0.72;
    slot.sprite.position.set(Math.round(slot.x), Math.round(slot.y));
    slot.sprite.scale.set(1);
    slot.sprite.alpha = 0.96;
    slot.sprite.visible = true;
  }

  private readonly emitEngineerFx = (
    kind: EngineerFxKind,
    x: number,
    y: number,
  ): void => {
    const jitter = (this.nextPseudoRand() - 0.5) * 16;
    if (kind === 'dust') {
      this.spawnFxParticle({
        x,
        y,
        vx: jitter * 0.6,
        vy: -12 - this.nextPseudoRand() * 10,
        maxLife: 0.38,
        startScale: 1.0,
        endScale: 0.5,
        shape: 'dust',
      });
    } else if (kind === 'spark') {
      this.spawnFxParticle({
        x,
        y,
        vx: jitter * 2.2,
        vy: -36 - this.nextPseudoRand() * 20,
        maxLife: 0.34,
        startScale: 1.0,
        endScale: 0.6,
        shape: 'spark',
      });
    } else if (kind === 'code') {
      this.spawnCodeParticle(x, y);
    } else if (kind === 'success') {
      this.spawnFxParticle({
        x: x - 8,
        y,
        vx: -20,
        vy: -32,
        maxLife: 0.48,
        startScale: 1.0,
        endScale: 0.5,
        shape: 'star',
      });
      this.spawnFxParticle({
        x: x + 8,
        y,
        vx: 20,
        vy: -32,
        maxLife: 0.48,
        startScale: 1.0,
        endScale: 0.5,
        shape: 'star',
      });
    } else {
      this.spawnFxParticle({
        x,
        y,
        vx: jitter * 0.35,
        vy: -18 - this.nextPseudoRand() * 8,
        maxLife: 0.85,
        startScale: 0.9,
        endScale: 1.1,
        shape: 'steam',
      });
    }
  };

  private readonly triggerRepairCheckmark = (targetTile: GridPoint): void => {
    const pos = isoToScreen(targetTile.gx, targetTile.gy, 68);
    const slot =
      this.checkmarks.find((c) => !c.active) ?? this.checkmarks[0];
    if (!slot) return;
    slot.active = true;
    slot.baseX = Math.round(pos.x);
    slot.baseY = Math.round(pos.y);
    slot.life = 0;
    slot.container.position.set(slot.baseX, slot.baseY);
    slot.container.scale.set(0.4);
    slot.container.alpha = 1;
    slot.container.visible = true;
  };

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    tone: FeedbackTone,
  ): void {
    const slot =
      this.floatingTexts.find((f) => !f.active) ??
      this.floatingTexts.reduce((oldest, curr) =>
        curr.life > oldest.life ? curr : oldest,
      );
    if (!slot) return;

    // Reference-style crisp pixel speech bubble text colors over #F8FAFC background
    const textColor =
      tone === 'success'
        ? 0x15803d
        : tone === 'cooling'
          ? 0x0369a1
          : tone === 'warning'
            ? 0xb45309
            : 0x0f172a;

    slot.label.text = text;
    slot.label.tint = textColor;

    const useLarge = text.length > 6;
    const textW = Math.ceil(slot.label.width);
    const fitsBakedSm = !useLarge && textW <= 40 && this.bubbleIncomeSmTex !== null;
    const fitsBakedLg = textW <= 64 && this.bubbleIncomeLgTex !== null;
    if (fitsBakedSm && this.bubbleIncomeSmTex) {
      slot.bubbleSprite.texture = this.bubbleIncomeSmTex;
      slot.bubbleSprite.visible = true;
      slot.bgFallback.visible = false;
      slot.label.position.set(0, -12);
    } else if (fitsBakedLg && this.bubbleIncomeLgTex) {
      slot.bubbleSprite.texture = this.bubbleIncomeLgTex;
      slot.bubbleSprite.visible = true;
      slot.bgFallback.visible = false;
      slot.label.position.set(0, -12);
    } else {
      slot.bubbleSprite.visible = false;
      slot.bgFallback.visible = true;
      const width = Math.max(54, textW + 16);
      const halfW = Math.round(width / 2);
      slot.bgFallback.clear();
      // White pixel-art speech bubble with #18222D outline and bottom pointer
      slot.bgFallback
        .rect(-halfW, -22, width, 18)
        .fill({ color: 0xf8fafc })
        .stroke({ color: PALETTE.outline, width: 1.5 });
      slot.bgFallback
        .poly([-4, -4, 4, -4, 0, 1])
        .fill({ color: 0xf8fafc })
        .stroke({ color: PALETTE.outline, width: 1.5 });
      // Cover inner stroke seam between box and pointer
      slot.bgFallback.rect(-3, -5, 6, 2).fill({ color: 0xf8fafc });
      slot.label.position.set(0, -13);
    }

    // Anti-overlap staggering against currently active bubbles
    let baseX = Math.round(x);
    let baseY = Math.round(y);
    for (let pass = 0; pass < 3; pass++) {
      let collided = false;
      for (let i = 0; i < this.floatingTexts.length; i++) {
        const other = this.floatingTexts[i];
        if (!other.active || other === slot) continue;
        if (
          Math.abs(other.baseX - baseX) < 58 &&
          Math.abs(other.baseY - baseY) < 26
        ) {
          baseY -= 26;
          collided = true;
        }
      }
      if (!collided) break;
    }

    slot.active = true;
    slot.baseX = baseX;
    slot.baseY = baseY;
    slot.life = 0;
    slot.maxLife = tone === 'warning' ? 1.4 : 2.1;
    slot.container.position.set(baseX, baseY);
    slot.container.scale.set(0.6);
    slot.container.alpha = 1;
    slot.container.visible = true;
  }

  private processNewFeedback(state: GameState): void {
    if (!this.hasInitializedFeedback) {
      this.hasInitializedFeedback = true;
      const latest = state.recentFeedback[state.recentFeedback.length - 1];
      this.lastSeenFeedbackId = latest?.id ?? 0;
      return;
    }

    for (const fb of state.recentFeedback) {
      if (fb.id <= this.lastSeenFeedbackId) continue;
      this.lastSeenFeedbackId = fb.id;
      this.displayFeedbackOnCanvas(fb);
    }
  }

  private displayFeedbackOnCanvas(fb: MaintenanceFeedback): void {
    let anchorPos: Point2D;
    let checkTile: GridPoint | null = null;

    const layout = this.getLayout();
    if (fb.targetKind === 'desk') {
      anchorPos = isoToScreen(layout.deskTile.gx, layout.deskTile.gy, 66);
      checkTile = layout.deskTile;
    } else if (fb.targetKind === 'hardware' && fb.targetHardwareId !== null) {
      const handle = this.machineById.get(fb.targetHardwareId);
      if (handle) {
        anchorPos = {
          x: handle.fxOrigin.x,
          y: handle.fxOrigin.y - 16,
        };
        checkTile = { gx: handle.gx, gy: handle.gy };
      } else {
        anchorPos = isoToScreen(3.5, 3, 72);
      }
    } else {
      anchorPos = isoToScreen(layout.gridSize * 0.45, layout.gridSize * 0.35, 78);
    }

    const compactText =
      fb.text === 'Logs purgados'
        ? '✓ Logs'
        : fb.text.length > 18
          ? `${fb.text.slice(0, 16)}…`
          : fb.text;
    this.spawnFloatingText(anchorPos.x, anchorPos.y, compactText, fb.tone);
    if (fb.tone !== 'warning' && checkTile !== null) {
      this.triggerRepairCheckmark(checkTile);
    }
  }

  // ===========================================================================
  // Touch / Mouse Camera Controls (Pan + Pinch-to-Zoom + Wheel + Tap Precision)
  // ===========================================================================

  private bindCameraEvents(): void {
    const canvas = this.app.canvas;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private unbindCameraEvents(): void {
    const canvas = this.app.canvas;
    if (!canvas) return;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.style.cursor = '';
  }

  private getCanvasLocalCoords(clientX: number, clientY: number): Point2D {
    const rect = this.app.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  private isScreenPointOverElectricalPanel(
    screenX: number,
    screenY: number,
    minTouchCssPx = 48,
  ): boolean {
    const worldX = (screenX - this.camX) / this.camZoom;
    const worldY = (screenY - this.camY) / this.camZoom;
    const minWorldTarget = minTouchCssPx / Math.max(MIN_ZOOM, this.camZoom);
    const hb = this.electricalPanelHitBox;
    const padX = Math.max(4, (minWorldTarget - hb.w) / 2);
    const padY = Math.max(4, (minWorldTarget - hb.h) / 2);
    return (
      worldX >= hb.x - padX &&
      worldX <= hb.x + hb.w + padX &&
      worldY >= hb.y - padY &&
      worldY <= hb.y + hb.h + padY
    );
  }

  private readonly handlePointerLeave = (): void => {
    if (this.destroyed) return;
    this.isHoveringElectricalPanel = false;
    this.app.canvas.style.cursor = '';
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const pt = this.getCanvasLocalCoords(e.clientX, e.clientY);
    this.activePointers.set(e.pointerId, { x: pt.x, y: pt.y });

    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }

    if (this.activePointers.size === 1) {
      this.dragStartScreen = { x: pt.x, y: pt.y };
      this.dragStartCam = { x: this.camX, y: this.camY };
      this.isDraggingGesture = false;
    } else if (this.activePointers.size === 2) {
      // Enter pinch-to-zoom mode; suppress tap on release
      const pts = Array.from(this.activePointers.values());
      this.pinchStartDist = Math.max(
        10,
        Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      );
      this.pinchStartZoom = this.camZoom;
      this.pinchMidScreen = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      this.isDraggingGesture = true;
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const pt = this.getCanvasLocalCoords(e.clientX, e.clientY);

    if (!this.activePointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        const overPanel = this.isScreenPointOverElectricalPanel(pt.x, pt.y, 44);
        this.isHoveringElectricalPanel = overPanel;
        this.app.canvas.style.cursor = overPanel ? 'pointer' : '';
      }
      return;
    }
    this.activePointers.set(e.pointerId, { x: pt.x, y: pt.y });

    if (this.activePointers.size === 2 && this.pinchMidScreen) {
      this.camTweenActive = false;
      const pts = Array.from(this.activePointers.values());
      const dist = Math.max(
        10,
        Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      );
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const targetZoom = this.pinchStartZoom * (dist / this.pinchStartDist);
      this.setZoomAroundScreenPoint(targetZoom, midX, midY);
      this.cameraUserMoved = true;
      return;
    }

    if (
      this.activePointers.size === 1 &&
      this.dragStartScreen &&
      this.dragStartCam
    ) {
      const dx = pt.x - this.dragStartScreen.x;
      const dy = pt.y - this.dragStartScreen.y;
      if (!this.isDraggingGesture && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        this.isDraggingGesture = true;
        this.camTweenActive = false;
      }
      if (this.isDraggingGesture) {
        this.camX = this.dragStartCam.x + dx;
        this.camY = this.dragStartCam.y + dy;
        this.cameraUserMoved = true;
        this.applyCameraTransform();
      }
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const pt = this.getCanvasLocalCoords(e.clientX, e.clientY);
    const wasSingleTap =
      this.activePointers.size === 1 && !this.isDraggingGesture;
    this.activePointers.delete(e.pointerId);

    try {
      this.app.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }

    if (wasSingleTap) {
      this.handleCanvasTap(pt.x, pt.y);
    }

    if (this.activePointers.size === 1) {
      const remaining = Array.from(this.activePointers.values())[0];
      this.dragStartScreen = { x: remaining.x, y: remaining.y };
      this.dragStartCam = { x: this.camX, y: this.camY };
    } else if (this.activePointers.size === 0) {
      this.dragStartScreen = null;
      this.dragStartCam = null;
      this.pinchMidScreen = null;
      this.isDraggingGesture = false;
    }
  };

  private readonly handlePointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.dragStartScreen = null;
      this.dragStartCam = null;
      this.pinchMidScreen = null;
      this.isDraggingGesture = false;
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.destroyed) return;
    e.preventDefault();
    this.camTweenActive = false;
    const pt = this.getCanvasLocalCoords(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    this.setZoomAroundScreenPoint(this.camZoom * factor, pt.x, pt.y);
    this.cameraUserMoved = true;
  };

  private setZoomAroundScreenPoint(
    nextZoomRaw: number,
    screenX: number,
    screenY: number,
  ): void {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
    if (Math.abs(nextZoom - this.camZoom) < 1e-4) return;
    const worldX = (screenX - this.camX) / this.camZoom;
    const worldY = (screenY - this.camY) / this.camZoom;
    this.camZoom = nextZoom;
    this.camX = screenX - worldX * this.camZoom;
    this.camY = screenY - worldY * this.camZoom;
    this.applyCameraTransform();
  }

  public zoomIn(): void {
    if (this.destroyed) return;
    this.camTweenActive = false;
    const steps = [0.35, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
    const nextStep = steps.find((s) => s > this.camZoom + 0.02) ?? MAX_ZOOM;
    this.setZoomAroundScreenPoint(
      nextStep,
      this.viewportW / 2,
      this.viewportH / 2,
    );
    this.cameraUserMoved = true;
  }

  public zoomOut(): void {
    if (this.destroyed) return;
    this.camTweenActive = false;
    const steps = [0.35, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
    let prevStep = MIN_ZOOM;
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i] < this.camZoom - 0.02) {
        prevStep = steps[i];
        break;
      }
    }
    this.setZoomAroundScreenPoint(
      prevStep,
      this.viewportW / 2,
      this.viewportH / 2,
    );
    this.cameraUserMoved = true;
  }

  private getLayout(): RoomLayout {
    const wings = this.state?.room.unlockedWings;
    if (wings && wings.length > 0) {
      return getCampusLayout(wings);
    }
    return getRoomLayout(this.state?.room.roomExpansionLevel ?? 0);
  }

  public resetCamera(): void {
    if (this.destroyed) return;
    this.camTweenActive = false;
    this.savedCameraBeforeFocus = null;
    const layout = this.getLayout();
    const isCompact = this.viewportW < 700;
    const topSafe = isCompact ? 112 : 106;
    const bottomSafe = isCompact ? 84 : 78;
    const usableW = Math.max(240, this.viewportW - 12);
    const usableH = Math.max(240, this.viewportH - topSafe - bottomSafe);

    // Frame unlocked wings accurately; when only Ala Core is unlocked, gently widen bounds
    // so both adjacent buyable blueprint plots (+ ALA ESTE / + ALA SUR) stay comfortably visible.
    const onlyCore = layout.unlockedWings.length === 1;
    const spanGx = onlyCore ? 23.2 : layout.maxGx;
    const spanGy = onlyCore ? 23.2 : layout.maxGy;
    const worldSpanW = (spanGx + spanGy) * 32 + 48;
    const worldSpanH = (spanGx + spanGy) * 16 + WALL_HEIGHT + 56;
    const fitW = usableW / worldSpanW;
    const fitH = usableH / worldSpanH;
    this.defaultZoom = Math.max(
      MIN_ZOOM,
      Math.min(
        isCompact ? 0.68 : 1.02,
        Math.min(fitW, fitH) * (isCompact ? 0.96 : 1.0),
      ),
    );
    this.camZoom = this.defaultZoom;
    const centerGx = onlyCore ? 9.6 : (layout.maxGx - 1) * 0.5;
    const centerGy = onlyCore ? 9.6 : (layout.maxGy - 1) * 0.5;
    const centerWorld = isoToScreen(centerGx, centerGy, WALL_HEIGHT * 0.22);
    this.camX = this.viewportW / 2 - centerWorld.x * this.camZoom;
    this.camY = topSafe + usableH * 0.5 - centerWorld.y * this.camZoom;
    this.cameraUserMoved = false;
    this.applyCameraTransform();
  }

  /**
   * Moves the isometric camera immediately onto a grid coordinate (used by dev visual QA captures).
   */
  public focusWorldPoint(
    gx: number,
    gy: number,
    zoom: number,
    elevation = 24,
  ): void {
    if (this.destroyed) return;
    this.camTweenActive = false;
    this.savedCameraBeforeFocus = null;
    this.focusTarget = null;
    const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
    const anchor = isoToScreen(gx, gy, elevation);
    this.camZoom = clampedZoom;
    this.camX = this.viewportW * 0.5 - anchor.x * clampedZoom;
    this.camY = this.viewportH * 0.52 - anchor.y * clampedZoom;
    this.cameraUserMoved = true;
    this.applyCameraTransform();
    this.updateMachineBadgeVisibility();
  }

  /**
   * Returns current camera coordinates and viewport metrics for visual QA diagnostics.
   */
  public getCameraState(): {
    readonly x: number;
    readonly y: number;
    readonly zoom: number;
    readonly defaultZoom: number;
    readonly viewportW: number;
    readonly viewportH: number;
  } {
    return {
      x: Math.round(this.camX * 100) / 100,
      y: Math.round(this.camY * 100) / 100,
      zoom: Math.round(this.camZoom * 1000) / 1000,
      defaultZoom: Math.round(this.defaultZoom * 1000) / 1000,
      viewportW: this.viewportW,
      viewportH: this.viewportH,
    };
  }

  /**
   * Smoothly zooms & centers the isometric camera onto any inspected 5U rack cabinet
   * or floor/wall hardware unit (Edge Firewall, Tower, Wall A/C, Floor UPS),
   * and smoothly restores the previous camera position & zoom when closed (target === null).
   */
  public setFocusTarget(target: CameraFocusTarget | null): void {
    if (this.destroyed) return;
    if (
      this.focusTarget !== null &&
      target !== null &&
      this.focusTarget.kind === target.kind &&
      this.focusTarget.id === target.id
    ) {
      return;
    }
    if (this.focusTarget === null && target === null) return;

    if (target !== null) {
      if (this.focusTarget === null) {
        this.savedCameraBeforeFocus = {
          x: this.camX,
          y: this.camY,
          zoom: this.camZoom,
          userMoved: this.cameraUserMoved,
        };
      }
      this.focusTarget = target;
      const camTarget = this.computeFocusTarget(target);
      if (camTarget) {
        this.startCameraTween(
          camTarget.x,
          camTarget.y,
          camTarget.zoom,
          CAMERA_FOCUS_DURATION_SEC,
        );
      }
    } else {
      this.focusTarget = null;
      const saved = this.savedCameraBeforeFocus;
      this.savedCameraBeforeFocus = null;
      if (saved) {
        this.cameraUserMoved = saved.userMoved;
        this.startCameraTween(
          saved.x,
          saved.y,
          saved.zoom,
          CAMERA_FOCUS_DURATION_SEC,
        );
      }
    }
    this.updateOverheadTrayAlpha();
    this.updateMachineBadgeVisibility();
  }

  /**
   * Toggles active DevOps Desk debugging visuals (engineer typing at desk + pulsing green/cyan monitor glow).
   */
  public setDebugMode(active: boolean): void {
    if (this.destroyed) return;
    this.debugMode = active;
    if (this.deskHandle?.monitorGlow) {
      this.deskHandle.monitorGlow.visible = active;
    }
  }

  /**
   * Switches the tactical isometric view lens (Normal / Thermal Heatmap / Electrical Bus Overlay).
   */
  public setViewLens(lens: TacticalViewLens): void {
    if (this.destroyed) return;
    if (this.viewLens === lens) return;
    this.viewLens = lens;
    this.updateOverheadTrayAlpha();
    this.redrawTacticalOverlay();
  }

  /**
   * Auto-fades overhead cable trays to alpha 0.25 during focus mode or tactical lenses
   * so racks, floor grates, thermal heatmaps and electrical buses stay unobscured.
   */
  private updateOverheadTrayAlpha(): void {
    this.overheadTrayLayer.alpha =
      this.focusTarget !== null || this.viewLens !== 'normal' ? 0.25 : 1.0;
  }

  /**
   * Explicitly toggles permanent telemetry pills (rack occupancy, RPS, SAI/FW ratings)
   * over hardware and empty slot hint labels. Default is strictly `false` for a clean diorama.
   */
  public setShowServerTelemetryLabels(show: boolean): void {
    if (this.destroyed) return;
    if (this.showServerTelemetryLabels === show) return;
    this.showServerTelemetryLabels = show;
    this.updateMachineBadgeVisibility();
  }

  public getShowServerTelemetryLabels(): boolean {
    return this.showServerTelemetryLabels;
  }

  /**
   * Keeps the CPD diorama 100% free of permanent text pills over hardware by default.
   * When the user activates the telemetry toggle, shows rack/server/SAI/FW labels cleanly.
   * Diegetic pixel-art alert bubbles (`!`, wrench, disk, cable) remain visible independent of text labels.
   */
  private updateMachineBadgeVisibility(): void {
    const showLabels = this.showServerTelemetryLabels;
    this.slotHintLayer.children.forEach((child) => {
      if (!(child instanceof Graphics)) {
        child.visible = showLabels;
      }
    });
    if (this.deskHandle?.labelBadge) {
      this.deskHandle.labelBadge.visible = showLabels;
    }
    if (this.deskHandle?.secondaryBadge) {
      this.deskHandle.secondaryBadge.visible = showLabels;
    }
    for (let i = 0; i < this.machineHandles.length; i++) {
      const h = this.machineHandles[i];
      if (h.labelBadge) h.labelBadge.visible = showLabels;
      if (h.secondaryBadge) h.secondaryBadge.visible = showLabels;
    }
  }

  public getViewLens(): TacticalViewLens {
    return this.viewLens;
  }

  /**
   * Triggers a subtle damped camera shake (blackout, PSU burnout, Era milestone).
   * Automatically disabled when the user prefers reduced motion.
   */
  public triggerCameraShake(intensityPx = 5.5): void {
    if (this.destroyed || this.prefersReducedMotion) return;
    const clamped = Math.max(0, Math.min(6, intensityPx));
    if (clamped <= 0) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, clamped);
    this.shakeElapsed = 0;
    this.shakeDuration = CAMERA_SHAKE_DURATION_SEC;
  }

  /**
   * Forces a complete dirty-flag invalidation & scene resync (used on webglcontextrestored).
   */
  public forceResync(): void {
    if (this.destroyed) return;
    this.lastRoomSignature = '';
    this.lastSpritesSignature = '';
    this.lastHeaderSignature = '';
    this.syncSceneIncremental(true);
  }

  /**
   * Diagnostic counters exposed for QA tests to prove incremental dirty-flag rendering.
   */
  public getDirtyRebuildCounts(): { readonly room: number; readonly sprites: number } {
    return {
      room: this.roomRebuildCount,
      sprites: this.spritesRebuildCount,
    };
  }

  public getRoomRebuildCount(): number {
    return this.roomRebuildCount;
  }

  public getSpritesRebuildCount(): number {
    return this.spritesRebuildCount;
  }

  /**
   * Convenience wrapper focusing a 5U rack cabinet by id.
   */
  public setFocusedRack(rackId: string | null): void {
    this.setFocusTarget(rackId !== null ? { kind: 'rack', id: rackId } : null);
  }

  private computeFocusTarget(target: CameraFocusTarget): {
    readonly x: number;
    readonly y: number;
    readonly zoom: number;
  } | null {
    let gx: number;
    let gy: number;
    let elevation = 36;
    const isDesk = target.kind === 'desk';

    if (target.kind === 'desk') {
      const layout = this.getLayout();
      gx = layout.deskTile.gx + 0.35;
      gy = layout.deskTile.gy;
      elevation = 28;
    } else if (target.kind === 'rack') {
      const handle = this.machineHandles.find(
        (h) => h.kind === 'rackCabinet5u' && h.rackCabinetId === target.id,
      );
      if (handle) {
        gx = handle.gx;
        gy = handle.gy;
      } else if (this.state) {
        const layout = this.getLayout();
        const idx = this.state.racks.findIndex((r) => r.id === target.id);
        if (idx < 0 || idx >= layout.rackSlots.length) return null;
        const slot = layout.rackSlots[idx];
        gx = slot.gx;
        gy = slot.gy;
      } else {
        return null;
      }
    } else {
      const handle =
        this.machineById.get(target.id) ??
        this.machineHandles.find((h) => h.hardwareInstanceId === target.id) ??
        null;
      if (!handle) return null;
      gx = handle.gx;
      gy = handle.gy;
      elevation =
        handle.kind === 'ac'
          ? 74
          : handle.kind === 'switch' ||
              handle.kind === 'tower' ||
              handle.kind === 'ups'
            ? 32
            : 36;
    }

    const isCompact = this.viewportW < 700;
    const targetZoom = Math.max(
      MIN_ZOOM,
      Math.min(
        MAX_ZOOM,
        isDesk
          ? isCompact
            ? Math.max(this.defaultZoom * 1.92, 1.38)
            : Math.max(this.defaultZoom * 1.68, 1.48)
          : isCompact
            ? Math.max(this.defaultZoom * 1.78, 1.28)
            : Math.max(this.defaultZoom * 1.5, 1.38),
      ),
    );
    const anchor = isoToScreen(gx, gy, elevation);
    const screenTargetX = this.viewportW * 0.5;
    // Frame the zoomed equipment or DevOps desk cleanly in the upper viewport window above the drawer/terminal
    const screenTargetY = isDesk
      ? isCompact
        ? Math.max(120, this.viewportH * 0.2)
        : Math.max(126, this.viewportH * 0.25)
      : isCompact
        ? Math.max(136, this.viewportH * 0.25)
        : Math.max(130, this.viewportH * 0.29);

    const rawX = screenTargetX - anchor.x * targetZoom;
    const rawY = screenTargetY - anchor.y * targetZoom;
    return this.clampCameraValues(rawX, rawY, targetZoom);
  }

  private startCameraTween(
    toX: number,
    toY: number,
    toZoom: number,
    durationSec: number,
  ): void {
    this.camFromX = this.camX;
    this.camFromY = this.camY;
    this.camFromZoom = this.camZoom;
    const clamped = this.clampCameraValues(toX, toY, toZoom);
    this.camToX = clamped.x;
    this.camToY = clamped.y;
    this.camToZoom = clamped.zoom;
    this.camTweenElapsed = 0;
    this.camTweenDuration = Math.max(0.08, durationSec);
    this.camTweenActive = true;
  }

  private clampCameraValues(
    rawX: number,
    rawY: number,
    rawZoom: number,
  ): { readonly x: number; readonly y: number; readonly zoom: number } {
    const layout = this.getLayout();
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rawZoom));
    const scaleFactor = Math.max(layout.maxGx, layout.maxGy) / 14;
    const maxPanX = Math.max(380, 820 * scaleFactor * zoom);
    const maxPanY = Math.max(320, 680 * scaleFactor * zoom);
    const onlyCore = layout.unlockedWings.length === 1;
    const centerGx = onlyCore ? 8.0 : (layout.maxGx - 1) * 0.5;
    const centerGy = onlyCore ? 8.0 : (layout.maxGy - 1) * 0.5;
    const centerWorld = isoToScreen(centerGx, centerGy, WALL_HEIGHT * 0.28);
    const centerX = this.viewportW / 2 - centerWorld.x * zoom;
    const centerY = this.viewportH / 2 - centerWorld.y * zoom;

    return {
      x: Math.max(centerX - maxPanX, Math.min(centerX + maxPanX, rawX)),
      y: Math.max(centerY - maxPanY, Math.min(centerY + maxPanY, rawY)),
      zoom,
    };
  }

  private applyCameraTransform(shakeX = 0, shakeY = 0): void {
    // Clamp panning so the isometric CPD always stays comfortably reachable
    const clamped = this.clampCameraValues(this.camX, this.camY, this.camZoom);
    this.camX = clamped.x;
    this.camY = clamped.y;
    this.camZoom = clamped.zoom;

    this.worldContainer.position.set(
      Math.round(this.camX + shakeX),
      Math.round(this.camY + shakeY),
    );
    this.worldContainer.scale.set(this.camZoom);
    this.updateMachineBadgeVisibility();
  }

  /**
   * Accurate camera-aware hit test guaranteeing >= 44x44 CSS px touch targets
   * across reception door crates (wrench icon), racks, floor/wall hardware units, and the DevOps Desk:
   * - Tapping a DELIVERED_AT_DOOR crate or its pulsing wrench badge dispatches START_INSTALL_DELIVERY.
   * - Tapping any 5U rack or floor/wall equipment zooms smoothly onto it and opens its interactive front view.
   * - Tapping the DevOps Desk sends the engineer for a quick coffee rest.
   */
  private handleCanvasTap(screenX: number, screenY: number): void {
    const state = this.state;
    if (!state) return;

    const worldX = (screenX - this.camX) / this.camZoom;
    const worldY = (screenY - this.camY) / this.camZoom;
    const minWorldTarget = MIN_SCREEN_TOUCH_PX / Math.max(MIN_ZOOM, this.camZoom);
    const minCrateTarget = 52 / Math.max(MIN_ZOOM, this.camZoom);

    // 0. Priority hit test on visible DELIVERED_AT_DOOR crates & their pulsing wrench badges
    let bestDoorCrate: IsoMachineHandle | null = null;
    for (const handle of this.machineHandles) {
      if (
        handle.kind !== 'doorCrate' ||
        handle.deliveryId == null ||
        handle.deliveryStatus !== 'DELIVERED_AT_DOOR' ||
        !handle.container.visible
      ) {
        continue;
      }
      const hb = handle.hitBox;
      const padX = Math.max(0, (minCrateTarget - hb.w) / 2);
      const padY = Math.max(0, (minCrateTarget - hb.h) / 2);
      const inside =
        worldX >= hb.x - padX &&
        worldX <= hb.x + hb.w + padX &&
        worldY >= hb.y - padY &&
        worldY <= hb.y + hb.h + padY;
      if (
        inside &&
        (bestDoorCrate === null || handle.zIndex >= bestDoorCrate.zIndex)
      ) {
        bestDoorCrate = handle;
      }
    }

    if (bestDoorCrate && bestDoorCrate.deliveryId) {
      this.handleDoorCrateTap(bestDoorCrate);
      return;
    }

    // 0a. Direct tap inside the wall electrical cabinet visual bounds opens Power Panel Sheet
    const panelHb = this.electricalPanelHitBox;
    const directPanelHit =
      worldX >= panelHb.x - 4 &&
      worldX <= panelHb.x + panelHb.w + 4 &&
      worldY >= panelHb.y - 4 &&
      worldY <= panelHb.y + panelHb.h + 4;
    if (directPanelHit) {
      this.electricalPanelTapFlash = 1;
      this.onOpenPowerPanel();
      return;
    }

    const candidates: IsoMachineHandle[] = [];
    if (this.deskHandle) {
      candidates.push(this.deskHandle);
    }
    for (const handle of this.machineHandles) {
      if (
        handle.hardwareInstanceId !== null ||
        handle.rackCabinetId != null ||
        (handle.kind === 'reservedSlot' &&
          handle.deliveryId != null &&
          handle.deliveryStatus === 'DELIVERED_AT_DOOR')
      ) {
        candidates.push(handle);
      }
    }

    let bestMatch: IsoMachineHandle | null = null;
    for (const handle of candidates) {
      const hb = handle.hitBox;
      const padX = Math.max(0, (minWorldTarget - hb.w) / 2);
      const padY = Math.max(0, (minWorldTarget - hb.h) / 2);
      const inside =
        worldX >= hb.x - padX &&
        worldX <= hb.x + hb.w + padX &&
        worldY >= hb.y - padY &&
        worldY <= hb.y + hb.h + padY;

      if (inside && (bestMatch === null || handle.zIndex >= bestMatch.zIndex)) {
        bestMatch = handle;
      }
    }

    if (!bestMatch) {
      if (this.isScreenPointOverElectricalPanel(screenX, screenY, 48)) {
        this.electricalPanelTapFlash = 1;
        this.onOpenPowerPanel();
        return;
      }
      // Check buyable adjacent wing blueprint plots (pill with >=44px touch pad or diamond bounds)
      const isoPt = screenToIso(worldX, worldY);
      const minPlotTouchW = 48 / Math.max(MIN_ZOOM, this.camZoom);
      const minPlotTouchH = 44 / Math.max(MIN_ZOOM, this.camZoom);
      for (const plot of this.buyableWingPlots) {
        const hw = Math.max(plot.pillHitW, minPlotTouchW) * 0.5;
        const hh = Math.max(plot.pillHitH, minPlotTouchH) * 0.5;
        const hitPill =
          worldX >= plot.pillCenter.x - hw &&
          worldX <= plot.pillCenter.x + hw &&
          worldY >= plot.pillCenter.y - hh &&
          worldY <= plot.pillCenter.y + hh;
        const hitDiamond =
          isoPt.gx >= plot.originGx - 0.5 &&
          isoPt.gx < plot.originGx + plot.size - 0.5 &&
          isoPt.gy >= plot.originGy - 0.5 &&
          isoPt.gy < plot.originGy + plot.size - 0.5;
        if (hitPill || hitDiamond) {
          if (state.money >= plot.cost) {
            this.onBuyRoomWing(plot.wingId);
            this.spawnFloatingText(
              plot.pillCenter.x,
              plot.pillCenter.y - 16,
              `+${plot.shortName}!`,
              'success',
            );
          } else {
            this.spawnFloatingText(
              plot.pillCenter.x,
              plot.pillCenter.y - 16,
              `Necesitas $${plot.cost.toLocaleString('en-US')}`,
              'warning',
            );
          }
          return;
        }
      }
      return;
    }

    // 0b. Tapping a reserved floor/wall slot whose box is already waiting at the door installs it
    if (
      bestMatch.kind === 'reservedSlot' &&
      bestMatch.deliveryId != null &&
      bestMatch.deliveryStatus === 'DELIVERED_AT_DOOR'
    ) {
      this.handleDoorCrateTap(bestMatch);
      return;
    }

    // 1. Tapping a 5U rack cabinet smoothly zooms onto it and opens its interactive 5U front view
    if (bestMatch.kind === 'rackCabinet5u' && bestMatch.rackCabinetId != null) {
      this.setFocusTarget({ kind: 'rack', id: bestMatch.rackCabinetId });
      this.onSelectRack(bestMatch.rackCabinetId);
      return;
    }

    // 2. Tapping any floor/wall CPD equipment (Edge Firewall, Tower, Wall A/C, Floor UPS)
    // smoothly zooms onto it and opens its interactive equipment front view
    if (bestMatch.hardwareInstanceId !== null) {
      this.setFocusTarget({ kind: 'hardware', id: bestMatch.hardwareInstanceId });
      this.onSelectHardware(bestMatch.hardwareInstanceId);
      return;
    }

    // 3. Tapping the DevOps Desk runs the coffee quick rest
    if (state.status === 'game_over' || state.status === 'era_2_unlocked') {
      return;
    }

    const target: SmartTapTarget = { kind: 'desk' };
    const floatAnchor: Point2D = {
      x: bestMatch.fxOrigin.x,
      y: bestMatch.fxOrigin.y - 16,
    };

    if (state.engineer.lockoutRemainingTicks > 0) {
      this.onSmartMaintain(target);
      this.spawnFloatingText(
        floatAnchor.x,
        floatAnchor.y,
        `Burnout (${state.engineer.lockoutRemainingTicks}t)`,
        'warning',
      );
      return;
    }
    if (state.engineer.activeTask !== null) {
      this.onSmartMaintain(target);
      this.spawnFloatingText(
        floatAnchor.x,
        floatAnchor.y,
        'DevOps ocupado',
        'warning',
      );
      return;
    }
    if (state.engineer.deskRestCooldownRemaining > 0) {
      this.onSmartMaintain(target);
      this.spawnFloatingText(
        floatAnchor.x,
        floatAnchor.y,
        `Cooldown ${state.engineer.deskRestCooldownRemaining}t`,
        'warning',
      );
      return;
    }

    const layout = this.getLayout();
    this.engineerSprite.commandRepairAt(
      layout.deskStandTile,
      layout.deskTile,
      'coffee',
      this.blockedTiles,
      0.34,
      () => this.onSmartMaintain(target),
    );
  }

  private handleDoorCrateTap(handle: IsoMachineHandle): void {
    const state = this.state;
    const deliveryId = handle.deliveryId;
    if (!state || !deliveryId) return;
    if (state.status === 'game_over' || state.status === 'era_2_unlocked') {
      return;
    }

    const floatAnchor: Point2D = {
      x: handle.fxOrigin.x,
      y: handle.fxOrigin.y - 16,
    };

    if (state.engineer.lockoutRemainingTicks > 0) {
      this.onStartInstallDelivery(deliveryId);
      this.spawnFloatingText(
        floatAnchor.x,
        floatAnchor.y,
        `Burnout (${state.engineer.lockoutRemainingTicks}t)`,
        'warning',
      );
      return;
    }
    if (state.engineer.activeTask !== null) {
      this.onStartInstallDelivery(deliveryId);
      this.spawnFloatingText(
        floatAnchor.x,
        floatAnchor.y,
        'DevOps ocupado',
        'warning',
      );
      return;
    }

    this.onStartInstallDelivery(deliveryId);
  }

  public resize(width: number, height: number): void {
    if (this.destroyed || width <= 0 || height <= 0) return;
    this.viewportW = width;
    this.viewportH = height;
    if (this.focusTarget !== null) {
      const target = this.computeFocusTarget(this.focusTarget);
      if (target) {
        this.camX = target.x;
        this.camY = target.y;
        this.camZoom = target.zoom;
        this.camTweenActive = false;
        this.applyCameraTransform();
      } else {
        this.applyCameraTransform();
      }
    } else if (!this.cameraUserMoved) {
      this.resetCamera();
    } else {
      this.applyCameraTransform();
    }
    this.redrawBackdrop();
  }

  public updateState(
    state: GameState,
    selectedHardwareId: string | null,
    selectedRackId: string | null = null,
  ): void {
    if (this.destroyed) return;
    const wingsKey = (state.room.unlockedWings ?? ['wing_core']).join(',');
    const prevWingsKey = this.lastUnlockedWingsKey;
    this.state = state;
    this.selectedHardwareId = selectedHardwareId;
    this.selectedRackId = selectedRackId;
    this.trackDeliveryTransitions(state);
    this.syncSceneIncremental(false);

    if (prevWingsKey !== wingsKey) {
      this.lastUnlockedWingsKey = wingsKey;
      const layout = this.getLayout();
      // Blast door stays permanently fixed at DOOR_WALL_GY (ZERO SHIFT invariant)
      this.doorLayer.position.set(0, 0);
      if (prevWingsKey === null || !this.focusTarget) {
        this.resetCamera();
      }
      if (prevWingsKey === null) {
        this.engineerSprite.setGridPosition(
          layout.deskStandTile.gx,
          layout.deskStandTile.gy,
        );
      }
    }

    // Refresh Cities: Skylines plot affordability tint cleanly without rebuilding room shell
    const nextPurchasable = getNextPurchasableWings(
      state.room.unlockedWings ?? ['wing_core'],
    );
    const affordKey = nextPurchasable
      .map((w) => `${w.id}:${state.money >= w.purchaseCost ? 1 : 0}`)
      .join(',');
    if (affordKey !== this.lastWingPlotAffordKey) {
      this.lastWingPlotAffordKey = affordKey;
      this.drawBuyableWingPlots();
    }

    this.processNewFeedback(state);
    this.processJuiceTransitions(state);
  }

  private buildRoomSignature(state: GameState): string {
    const fwCount = state.hardware.filter(
      (u) =>
        u.category === 'network' &&
        HARDWARE_BY_ID[u.hardwareId].mountType === 'floor',
    ).length;
    const cableTier =
      state.hardware.length >= 6 ? 2 : state.hardware.length >= 4 ? 1 : 0;
    const isOverload =
      !state.room.isBreakerTripped &&
      state.room.totalPowerWatts > state.room.contractedGridWatts + 1e-6;
    const coldAisle = Boolean(
      state.room.hasColdAisleContainment || state.hasColdAisleContainment,
    );
    return [
      state.currentEra,
      state.room.roomTier,
      state.room.roomExpansionLevel,
      (state.room.unlockedWings ?? ['wing_core']).join(','),
      state.racks.length,
      fwCount,
      state.room.isBreakerTripped ? 1 : 0,
      isOverload ? 1 : 0,
      coldAisle ? 1 : 0,
      state.room.powerZoneUnlocked ? 1 : 0,
      cableTier,
    ].join('|');
  }

  private buildSpritesSignature(state: GameState): string {
    return computeStructuralSpritesSignature(
      state,
      this.selectedHardwareId,
      this.selectedRackId,
    );
  }

  private syncSceneIncremental(force: boolean): void {
    const state = this.state;
    if (!state) return;

    const isInitialBuild = this.lastRoomSignature === '';
    if (force || isInitialBuild) {
      this.redrawBackdrop();
    } else {
      this.updateAtmosphereOverlays();
    }

    const roomSig = this.buildRoomSignature(state);
    if (force || roomSig !== this.lastRoomSignature) {
      this.lastRoomSignature = roomSig;
      this.roomRebuildCount += 1;
      this.drawIsometricRoomShell();
      this.drawColdAisleContainment();
      this.updateWallEraPlaque();
    }

    const spritesSig = this.buildSpritesSignature(state);
    if (force || spritesSig !== this.lastSpritesSignature) {
      this.lastSpritesSignature = spritesSig;
      this.spritesRebuildCount += 1;
      this.drawMachinesAndCables();
    }

    if (this.viewLens !== 'normal' || force) {
      this.redrawTacticalOverlay();
    }
    this.updateOverheadTrayAlpha();
  }

  private processJuiceTransitions(state: GameState): void {
    if (!this.hasInitializedJuice) {
      this.prevJuiceTick = state.tick;
      this.prevJuiceEra = state.currentEra;
      this.prevJuiceBreakerTripped = state.room.isBreakerTripped;
      this.prevJuiceCompletedContracts = state.contracts.completedCount;
      this.prevJuiceMoney = state.money;
      this.prevJuicePsuIncidentIds.clear();
      for (const inc of state.activeIncidents) {
        if (inc.incidentId === 'inc_psu_burnout') {
          this.prevJuicePsuIncidentIds.add(inc.id);
        }
      }
      this.hasInitializedJuice = true;
      return;
    }

    const deskTile = this.getLayout().deskTile;
    const deskAnchor = isoToScreen(deskTile.gx, deskTile.gy, 58);
    const centerAnchor = isoToScreen(3.5, 2.5, 72);

    // 1. Breaker blackout shake (strongest damped punch, disabled under reduced-motion)
    if (!this.prevJuiceBreakerTripped && state.room.isBreakerTripped) {
      this.triggerCameraShake(6.0);
    }

    // 2. PSU burnout hardware explosion shake
    const currentPsuIds = new Set<string>();
    let hasNewPsuBurnout = false;
    for (const inc of state.activeIncidents) {
      if (inc.incidentId === 'inc_psu_burnout') {
        currentPsuIds.add(inc.id);
        if (!this.prevJuicePsuIncidentIds.has(inc.id)) {
          hasNewPsuBurnout = true;
        }
      }
    }
    if (hasNewPsuBurnout) {
      this.triggerCameraShake(4.5);
    }

    // 3. Era unlock milestone shake + golden celebration callout
    if (state.currentEra > this.prevJuiceEra) {
      this.triggerCameraShake(3.5);
      this.spawnFloatingText(
        centerAnchor.x,
        centerAnchor.y - 26,
        `★ ERA ${state.currentEra} DESBLOQUEADA`,
        'success',
      );
    }

    // 4. Contract milestone bonus floating payout
    if (
      state.contracts.completedCount > this.prevJuiceCompletedContracts &&
      state.economy.lastTickContractBonuses > 0
    ) {
      this.spawnFloatingText(
        deskAnchor.x,
        deskAnchor.y - 22,
        `+$${Math.round(state.economy.lastTickContractBonuses)} ★`,
        'success',
      );
    } else if (
      state.tick > this.prevJuiceTick &&
      state.tick % SIMULATION_CONFIG.billingCycleTicks === 0 &&
      state.economy.lastTickRevenue > 0
    ) {
      // 5. Periodic billing cycle revenue float
      this.spawnFloatingText(
        centerAnchor.x,
        centerAnchor.y - 12,
        `+$${Math.round(state.economy.lastTickRevenue)}`,
        'success',
      );
    }

    // 6. Significant CapEx purchase callout above DevOps Desk
    if (
      state.tick === this.prevJuiceTick &&
      state.money - this.prevJuiceMoney <= -150
    ) {
      this.spawnFloatingText(
        deskAnchor.x,
        deskAnchor.y - 8,
        `-$${Math.round(this.prevJuiceMoney - state.money)}`,
        'warning',
      );
    }

    this.prevJuiceTick = state.tick;
    this.prevJuiceEra = state.currentEra;
    this.prevJuiceBreakerTripped = state.room.isBreakerTripped;
    this.prevJuiceCompletedContracts = state.contracts.completedCount;
    this.prevJuiceMoney = state.money;
    this.prevJuicePsuIncidentIds.clear();
    for (const id of currentPsuIds) {
      this.prevJuicePsuIncidentIds.add(id);
    }
  }

  private updateWallEraPlaque(): void {
    // Era is displayed cleanly in the top HUD badge; keep canvas perimeter 100% free of clipped banners.
    if (this.lastHeaderSignature === 'empty') return;
    this.lastHeaderSignature = 'empty';
    for (const child of this.roomLabelLayer.removeChildren()) {
      child.destroy({ children: true });
    }
  }

  private redrawTacticalOverlay(): void {
    this.tacticalFloorLayer.clear();
    for (const child of this.tacticalTileLayer.removeChildren()) {
      child.destroy();
    }
    this.tacticalDimOverlay.clear();
    this.tacticalBusGraphics.clear();
    for (const child of this.tacticalBadgesLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    for (let i = 0; i < this.tacticalFlowDots.length; i++) {
      this.tacticalFlowDots[i].active = false;
      this.tacticalFlowDots[i].sprite.visible = false;
    }

    const state = this.state;
    if (!state || this.viewLens === 'normal') {
      this.tacticalTileLayer.visible = false;
      this.tacticalFloorLayer.visible = false;
      this.tacticalTopLayer.visible = false;
      return;
    }

    this.tacticalTileLayer.visible = true;
    this.tacticalFloorLayer.visible = true;
    this.tacticalTopLayer.visible = true;

    const layout = this.getLayout();
    if (this.viewLens === 'thermal') {
      const field = computeThermalField(
        state,
        this.tacticalSources,
        Math.max(layout.maxGx, layout.maxGy),
        (gx, gy) => isTileInCampus(gx, gy, layout),
      );

      // 1. 14x14 pixel-art Bayer 2x2 dithered thermal floor tiles (exact 64x32 isometric grid)
      for (const tile of field.tiles) {
        const c = isoToScreen(tile.gx, tile.gy);
        const texId = resolveThermalTileSpriteId(tile.localTempC);
        const tex = this.pixelAtlas.getTexture(texId);
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0.5);
          sp.position.set(Math.round(c.x), Math.round(c.y));
          sp.alpha = Math.min(0.88, Math.max(0.52, tile.alpha + 0.34));
          this.tacticalTileLayer.addChild(sp);
        } else {
          drawIsoDiamond(
            this.tacticalFloorLayer,
            c.x,
            c.y,
            HALF_TILE_W - 2,
            HALF_TILE_H - 1,
          )
            .fill({ color: tile.color, alpha: tile.alpha })
            .stroke({ color: tile.color, width: 1, alpha: Math.min(0.7, tile.alpha + 0.16) });
        }
      }

      // 2. Cold airflow vectors from active A/C units + pooled pixel flow dots
      let dotIdx = 0;
      for (const vec of field.coolingVectors) {
        const fromPt = isoToScreen(vec.fromGx, vec.fromGy, 54);
        const toPt = isoToScreen(vec.toGx, vec.toGy, 12);
        this.tacticalBusGraphics
          .moveTo(Math.round(fromPt.x), Math.round(fromPt.y))
          .lineTo(Math.round(toPt.x), Math.round(toPt.y))
          .stroke({ color: PALETTE.outline, width: 4, alpha: 0.55 });
        this.tacticalBusGraphics
          .moveTo(Math.round(fromPt.x), Math.round(fromPt.y))
          .lineTo(Math.round(toPt.x), Math.round(toPt.y))
          .stroke({
            color: vec.isTurbo ? 0xa5f3fc : PALETTE.coolingCold,
            width: 2,
            alpha: 0.92,
          });

        const dotsPerVec = Math.min(2, this.tacticalFlowDots.length - dotIdx);
        for (let k = 0; k < dotsPerVec; k++) {
          const dot = this.tacticalFlowDots[dotIdx++];
          dot.active = true;
          dot.fromX = fromPt.x;
          dot.fromY = fromPt.y;
          dot.toX = toPt.x;
          dot.toY = toPt.y;
          dot.progress = (k * 0.5) % 1;
          dot.speed = vec.isTurbo ? 0.95 : 0.62;
          dot.sprite.tint = vec.isTurbo ? 0xa5f3fc : PALETTE.coolingCold;
          dot.sprite.visible = true;
        }
      }

      // 3. Top 4 hottest non-overlapping rack/tower hotspot badges
      const rankedHotspots = [...field.hotspots]
        .sort((a, b) => b.localTempC - a.localTempC)
        .slice(0, 4);
      const placedBadgeCoords: { x: number; y: number }[] = [];
      for (const hotspot of rankedHotspots) {
        const pos = isoToScreen(hotspot.gx, hotspot.gy, 98);
        let bx = Math.round(pos.x);
        let by = Math.round(pos.y);
        for (const prev of placedBadgeCoords) {
          if (Math.abs(prev.x - bx) < 86 && Math.abs(prev.y - by) < 18) {
            by = prev.y - 20;
          }
        }
        placedBadgeCoords.push({ x: bx, y: by });
        const pill = createPillBadge({
          text: hotspot.text,
          style:
            hotspot.localTempC >= 36
              ? this.spriteStyles.pillDangerMono
              : this.spriteStyles.pillMono,
          borderColor: hotspot.color,
          padX: 5,
          padY: 2,
        });
        pill.position.set(bx, by);
        this.tacticalBadgesLayer.addChild(pill);
      }
    } else if (this.viewLens === 'electrical') {
      // Subtle schematic contrast wash strictly over unlocked wing floor diamonds
      for (const wingId of layout.unlockedWings) {
        const def = ROOM_WINGS_BY_ID[wingId];
        const x0 = def.originGx - 0.5;
        const y0 = def.originGy - 0.5;
        const x1 = x0 + def.size;
        const y1 = y0 + def.size;
        const tc = isoToScreen(x0, y0);
        const rc = isoToScreen(x1, y0);
        const bc = isoToScreen(x1, y1);
        const lc = isoToScreen(x0, y1);
        this.tacticalDimOverlay
          .poly([tc.x, tc.y, rc.x, rc.y, bc.x, bc.y, lc.x, lc.y])
          .fill({ color: 0x091426, alpha: 0.28 });
      }

      const overlay = computeElectricalBuses(
        state,
        this.electricalPanelPoint,
        this.tacticalSources,
      );

      let dotIdx = 0;
      for (const seg of overlay.segments) {
        const strokeWidth = seg.isPrimaryBus ? 3 : 2;
        this.tacticalBusGraphics
          .moveTo(Math.round(seg.from.x), Math.round(seg.from.y))
          .lineTo(Math.round(seg.to.x), Math.round(seg.to.y))
          .stroke({ color: PALETTE.outline, width: strokeWidth + 2, alpha: 0.72 });
        this.tacticalBusGraphics
          .moveTo(Math.round(seg.from.x), Math.round(seg.from.y))
          .lineTo(Math.round(seg.to.x), Math.round(seg.to.y))
          .stroke({ color: seg.color, width: strokeWidth, alpha: 0.94 });

        // Crisp pixel diamond endpoints
        if (this.tacticalElecNodeTex) {
          const node = new Sprite(this.tacticalElecNodeTex);
          node.anchor.set(0.5, 0.5);
          node.position.set(Math.round(seg.to.x), Math.round(seg.to.y));
          node.tint = seg.color;
          this.tacticalBadgesLayer.addChild(node);
        }

        if (
          dotIdx < this.tacticalFlowDots.length &&
          !overlay.isBreakerTripped &&
          (seg.watts > 0 || seg.isUpsFeed)
        ) {
          const dot = this.tacticalFlowDots[dotIdx++];
          dot.active = true;
          dot.fromX = seg.from.x;
          dot.fromY = seg.from.y;
          dot.toX = seg.to.x;
          dot.toY = seg.to.y;
          dot.progress = (dotIdx * 0.27) % 1;
          dot.speed = Math.min(1.25, 0.45 + seg.loadRatio * 0.55);
          dot.sprite.tint = seg.color;
          dot.sprite.visible = true;
        }

        if (seg.label) {
          const pill = createPillBadge({
            text: seg.label,
            style:
              seg.loadRatio > 0.95 && seg.watts > 0
                ? this.spriteStyles.pillDangerMono
                : this.spriteStyles.pillMono,
            borderColor: seg.color,
            padX: 5,
            padY: 2,
          });
          pill.position.set(Math.round(seg.to.x), Math.round(seg.to.y - 26));
          this.tacticalBadgesLayer.addChild(pill);
        }
      }
    }
  }

  private trackDeliveryTransitions(state: GameState): void {
    const activeIds = new Set(state.pendingDeliveries.map((d) => d.id));

    // Clean up completed or cancelled delivery tracking
    for (const id of Array.from(this.pendingCourierDropIds)) {
      const d = state.pendingDeliveries.find((item) => item.id === id);
      if (!d || d.status !== 'DELIVERED_AT_DOOR') {
        this.pendingCourierDropIds.delete(id);
        this.courierSprite.cancelDelivery(id);
      }
    }
    for (const id of Array.from(this.pickedUpDeliveryIds)) {
      if (!activeIds.has(id)) {
        this.pickedUpDeliveryIds.delete(id);
      }
    }

    if (this.hasInitializedDeliveries) {
      const doorVisibleList = state.pendingDeliveries.filter(
        (d) =>
          d.status === 'DELIVERED_AT_DOOR' ||
          (d.status === 'INSTALLING' && !this.pickedUpDeliveryIds.has(d.id)),
      );

      for (const delivery of state.pendingDeliveries) {
        const prevStatus = this.previousDeliveryStatuses.get(delivery.id);
        if (
          prevStatus === 'IN_TRANSIT' &&
          delivery.status === 'DELIVERED_AT_DOOR'
        ) {
          const slotIdx = Math.max(
            0,
            doorVisibleList.findIndex((d) => d.id === delivery.id),
          );
          const slot = getReceptionSlotPosition(
            slotIdx,
            this.getLayout().doorReceptionSlots,
          );
          this.pendingCourierDropIds.add(delivery.id);
          this.courierSprite.enqueueDelivery({
            deliveryId: delivery.id,
            dropGx: slot.gx,
            dropGy: slot.gy,
          });
        }
      }
    }

    this.previousDeliveryStatuses.clear();
    for (const d of state.pendingDeliveries) {
      this.previousDeliveryStatuses.set(d.id, d.status);
    }
    this.hasInitializedDeliveries = true;
  }

  /**
   * Draws depth-sorted pixel-art Cold Aisle Containment framing strictly the 2-tile perforated
   * aisle between Row 1 (gy = 3) and Row 2 (gy = 6):
   * - Subtle floor wash in `containmentFloorLayer` (strictly below all racks).
   * - Rear-left end door & rear corner posts in `containmentBackLayer` inside `sortableLayer`
   *   at `zIndex = COLD_AISLE_BOUNDS.backZIndex` (8.95 < 10, strictly behind front row R5–R8).
   * - Flat glazed skylight roof resting flush on rack `roofY` (`RACK_CABINET_HEIGHT = 104`) and
   *   exposed free right-end narrow door (`gx = 10.48`, clear to the right of R8) in `containmentLayer`.
   * - Zero columns crossing front rack doors; crisp 1px steel frame with `#18222D` sel-out and
   *   subtle cyan glass (`alpha <= 0.14`).
   */
  /**
   * Renders depth-sorted 3D cutaway partition walls enclosing the DevOps Office / Breakroom
   * inside `sortableLayer` (above `roomTileLayer`), split per tile so interior props, desks,
   * shelves, doorway traffic, and exterior racks sort cleanly with zero clipping.
   */
  private addOfficeCutawayWallsToSortableLayer(
    state: GameState,
    layout: RoomLayout,
  ): void {
    const theme = getEraVisualTheme(state.currentEra);
    const t = 0.14; // wall thickness in grid tiles
    const bounds = layout.officeBounds;
    const backGy = bounds.minGy - 0.5;
    const leftGx = bounds.minGx - 0.5;
    const doorGx = layout.officeDoorGx;
    const doorStartGx = doorGx - 0.45;
    const doorEndGx = doorGx + 0.45;

    const drawIsoWallBox = (
      g: Graphics,
      gx0: number,
      gy0: number,
      gx1: number,
      gy1: number,
      height: number,
      topColor: number,
      frontGyColor: number,
      frontGxColor: number,
      addBaseboard = true,
    ): void => {
      const bNE = isoToScreen(gx1, gy0, 0);
      const bSE = isoToScreen(gx1, gy1, 0);
      const bSW = isoToScreen(gx0, gy1, 0);

      const tNW = isoToScreen(gx0, gy0, height);
      const tNE = isoToScreen(gx1, gy0, height);
      const tSE = isoToScreen(gx1, gy1, height);
      const tSW = isoToScreen(gx0, gy1, height);

      // Left-front (+gy) face (visible along back wall gy = minGy - 0.5)
      g.poly([tSW.x, tSW.y, tSE.x, tSE.y, bSE.x, bSE.y, bSW.x, bSW.y])
        .fill({ color: frontGyColor })
        .stroke({ color: PALETTE.outline, width: 1.5 });

      // Right-front (+gx) face (visible along left wall gx = minGx - 0.5)
      g.poly([tNE.x, tNE.y, tSE.x, tSE.y, bSE.x, bSE.y, bNE.x, bNE.y])
        .fill({ color: frontGxColor })
        .stroke({ color: PALETTE.outline, width: 1.5 });

      if (addBaseboard) {
        const bbH = 4;
        const mSW = isoToScreen(gx0, gy1, bbH);
        const mSE = isoToScreen(gx1, gy1, bbH);
        const mNE = isoToScreen(gx1, gy0, bbH);
        g.poly([mSW.x, mSW.y, mSE.x, mSE.y, bSE.x, bSE.y, bSW.x, bSW.y]).fill({
          color: PALETTE.wallBaseboard,
          alpha: 0.9,
        });
        g.poly([mNE.x, mNE.y, mSE.x, mSE.y, bSE.x, bSE.y, bNE.x, bNE.y]).fill({
          color: PALETTE.wallBaseboard,
          alpha: 0.8,
        });
      }

      // Top cap face
      g.poly([tNW.x, tNW.y, tNE.x, tNE.y, tSE.x, tSE.y, tSW.x, tSW.y])
        .fill({ color: topColor })
        .stroke({ color: PALETTE.outline, width: 1.5 });
    };

    const drawBackWallWindow = (
      g: Graphics,
      gx0: number,
      gx1: number,
      gyFace: number,
      botElev: number,
      topElev: number,
    ): void => {
      const pTL = isoToScreen(gx0, gyFace, topElev);
      const pTR = isoToScreen(gx1, gyFace, topElev);
      const pBR = isoToScreen(gx1, gyFace, botElev);
      const pBL = isoToScreen(gx0, gyFace, botElev);
      g.poly([pTL.x, pTL.y, pTR.x, pTR.y, pBR.x, pBR.y, pBL.x, pBL.y])
        .fill({ color: 0x1e293b, alpha: 0.9 })
        .stroke({ color: PALETTE.outline, width: 1.5 });
      const iTL = isoToScreen(gx0 + 0.08, gyFace, topElev - 2.5);
      const iTR = isoToScreen(gx1 - 0.08, gyFace, topElev - 2.5);
      const iBR = isoToScreen(gx1 - 0.08, gyFace, botElev + 2.5);
      const iBL = isoToScreen(gx0 + 0.08, gyFace, botElev + 2.5);
      g.poly([iTL.x, iTL.y, iTR.x, iTR.y, iBR.x, iBR.y, iBL.x, iBL.y]).fill({
        color: 0x7dd3fc,
        alpha: 0.34,
      });
      const midX = (gx0 + gx1) * 0.5;
      const mT = isoToScreen(midX, gyFace, topElev - 2);
      const mB = isoToScreen(midX, gyFace, botElev + 2);
      g.moveTo(mT.x, mT.y)
        .lineTo(mB.x, mB.y)
        .stroke({ color: PALETTE.trayMetalDark, width: 1.6 });
      const glA = isoToScreen(gx0 + 0.16, gyFace, botElev + 5);
      const glB = isoToScreen(gx0 + 0.38, gyFace, topElev - 4);
      g.moveTo(glA.x, glA.y)
        .lineTo(glB.x, glB.y)
        .stroke({ color: 0xe0f2fe, width: 1.2, alpha: 0.65 });
    };

    const drawLeftWallWindow = (
      g: Graphics,
      gxFace: number,
      gy0: number,
      gy1: number,
      botElev: number,
      topElev: number,
    ): void => {
      const pTL = isoToScreen(gxFace, gy0, topElev);
      const pTR = isoToScreen(gxFace, gy1, topElev);
      const pBR = isoToScreen(gxFace, gy1, botElev);
      const pBL = isoToScreen(gxFace, gy0, botElev);
      g.poly([pTL.x, pTL.y, pTR.x, pTR.y, pBR.x, pBR.y, pBL.x, pBL.y])
        .fill({ color: 0x1e293b, alpha: 0.9 })
        .stroke({ color: PALETTE.outline, width: 1.5 });
      const iTL = isoToScreen(gxFace, gy0 + 0.08, topElev - 2.5);
      const iTR = isoToScreen(gxFace, gy1 - 0.08, topElev - 2.5);
      const iBR = isoToScreen(gxFace, gy1 - 0.08, botElev + 2.5);
      const iBL = isoToScreen(gxFace, gy0 + 0.08, botElev + 2.5);
      g.poly([iTL.x, iTL.y, iTR.x, iTR.y, iBR.x, iBR.y, iBL.x, iBL.y]).fill({
        color: 0x7dd3fc,
        alpha: 0.3,
      });
      const glA = isoToScreen(gxFace, gy0 + 0.16, botElev + 5);
      const glB = isoToScreen(gxFace, gy0 + 0.36, topElev - 4);
      g.moveTo(glA.x, glA.y)
        .lineTo(glB.x, glB.y)
        .stroke({ color: 0xe0f2fe, width: 1.2, alpha: 0.55 });
    };

    const addSeg = (zIndex: number, drawFn: (g: Graphics) => void): void => {
      const g = new Graphics();
      g.zIndex = zIndex;
      g.eventMode = 'none';
      drawFn(g);
      this.sortableLayer.addChild(g);
    };

    // 1. Back wall framed open doorway aligned strictly to BFS doorway (doorGx, minGy-1 <-> minGy)
    addSeg(doorGx + backGy, (g) => {
      drawIsoWallBox(g, doorStartGx, backGy, doorStartGx + 0.08, backGy + t + 0.02, 34, PALETTE.woodLight, PALETTE.woodDark, PALETTE.woodDark, false);
      drawIsoWallBox(g, doorEndGx - 0.08, backGy, doorEndGx, backGy + t + 0.02, 34, PALETTE.woodLight, PALETTE.woodDark, PALETTE.woodDark, false);
      const hNW = isoToScreen(doorStartGx, backGy, 42);
      const hNE = isoToScreen(doorEndGx, backGy, 42);
      const hSE = isoToScreen(doorEndGx, backGy + t, 42);
      const hSW = isoToScreen(doorStartGx, backGy + t, 42);
      const hBSW = isoToScreen(doorStartGx, backGy + t, 34);
      const hBSE = isoToScreen(doorEndGx, backGy + t, 34);
      g.poly([hSW.x, hSW.y, hSE.x, hSE.y, hBSE.x, hBSE.y, hBSW.x, hBSW.y])
        .fill({ color: theme.wallLeft })
        .stroke({ color: PALETTE.outline, width: 1.4 });
      g.poly([hNW.x, hNW.y, hNE.x, hNE.y, hSE.x, hSE.y, hSW.x, hSW.y])
        .fill({ color: theme.wallCapTop })
        .stroke({ color: PALETTE.outline, width: 1.4 });
      // Ajar wooden door leaf swung inward cleanly clear of doorway center
      const dA = isoToScreen(doorStartGx + 0.08, backGy + t, 0);
      const dB = isoToScreen(doorStartGx + 0.28, backGy + 0.5, 0);
      const dBT = isoToScreen(doorStartGx + 0.28, backGy + 0.5, 32);
      const dAT = isoToScreen(doorStartGx + 0.08, backGy + t, 32);
      g.poly([dAT.x, dAT.y, dBT.x, dBT.y, dB.x, dB.y, dA.x, dA.y])
        .fill({ color: PALETTE.woodLight })
        .stroke({ color: PALETTE.outline, width: 1.4 });
      const knob = isoToScreen(doorStartGx + 0.22, backGy + 0.4, 15);
      g.circle(knob.x, knob.y, 1.5).fill({ color: PALETTE.hazardYellow });
    });

    // 2. Remaining solid back wall segments right of the doorway up to outer wall edge
    for (let gx = Math.floor(doorEndGx); gx <= bounds.maxGx; gx++) {
      const segStart = Math.max(doorEndGx, gx - 0.5);
      const segEnd = gx + 0.5;
      if (segEnd <= segStart + 0.01) continue;
      const isWindow = gx === doorGx + 1;
      addSeg(gx + backGy - 0.1, (g) => {
        drawIsoWallBox(
          g,
          segStart,
          backGy,
          segEnd,
          backGy + t,
          42,
          theme.wallCapTop,
          theme.wallLeft,
          theme.wallRight,
        );
        if (isWindow && segEnd - segStart >= 0.7) {
          drawBackWallWindow(g, segStart + 0.1, segEnd - 0.1, backGy + t, 14, 34);
        }
      });
    }

    // 3. Solid left cutaway wall segments along gx = leftGx (no gap — strictly impassable!)
    for (let gy = bounds.minGy; gy <= bounds.maxGy; gy++) {
      const segStart = gy === bounds.minGy ? backGy : gy - 0.5;
      const segEnd = gy + 0.5;
      const isLast = gy === bounds.maxGy;
      const isWindow = gy === bounds.minGy + 1;
      addSeg(leftGx + gy - 0.1, (g) => {
        drawIsoWallBox(
          g,
          leftGx,
          segStart,
          leftGx + t,
          segEnd,
          isLast ? 26 : 42,
          theme.wallCapTop,
          theme.wallLeft,
          theme.wallRight,
        );
        if (isWindow && !isLast) {
          drawLeftWallWindow(g, leftGx + t, segStart + 0.15, segEnd - 0.15, 14, 34);
        }
      });
    }
  }

  private drawBuyableWingPlots(): void {
    this.wingPlotsLayer.clear();
    for (const child of this.wingPlotBadgesLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    this.buyableWingPlots = [];

    const state = this.state;
    if (!state) return;
    const layout = this.getLayout();
    const purchasable = getNextPurchasableWings(layout.unlockedWings);
    if (purchasable.length === 0) return;

    const drawDashedSegment = (
      g: Graphics,
      p0: Point2D,
      p1: Point2D,
      color: number,
      width: number,
      alpha: number,
      dashes: number,
    ): void => {
      for (let d = 0; d < dashes; d++) {
        const t0 = d / dashes;
        const t1 = (d + 0.58) / dashes;
        g.moveTo(p0.x + (p1.x - p0.x) * t0, p0.y + (p1.y - p0.y) * t0).lineTo(
          p0.x + (p1.x - p0.x) * t1,
          p0.y + (p1.y - p0.y) * t1,
        );
      }
      g.stroke({ color, width, alpha });
    };

    for (const wing of purchasable) {
      const affordable = state.money >= wing.purchaseCost;
      const strokeColor = affordable ? 0x38bdf8 : 0x94a3b8;
      const fillColor = affordable ? 0x0ea5e9 : 0x334155;
      const fillAlpha = affordable ? 0.11 : 0.06;

      const x0 = wing.originGx - 0.5;
      const y0 = wing.originGy - 0.5;
      const x1 = x0 + wing.size;
      const y1 = y0 + wing.size;

      const tc = isoToScreen(x0, y0);
      const rc = isoToScreen(x1, y0);
      const bc = isoToScreen(x1, y1);
      const lc = isoToScreen(x0, y1);

      // Subtle translucent blueprint wash over the adjacent plot
      this.wingPlotsLayer
        .poly([tc.x, tc.y, rc.x, rc.y, bc.x, bc.y, lc.x, lc.y])
        .fill({ color: fillColor, alpha: fillAlpha });

      // Architectural 3-tile internal dashed guide grid
      for (let step = 3; step < wing.size; step += 3) {
        const aX = isoToScreen(x0 + step, y0);
        const bX = isoToScreen(x0 + step, y1);
        this.wingPlotsLayer
          .moveTo(aX.x, aX.y)
          .lineTo(bX.x, bX.y)
          .stroke({ color: strokeColor, width: 1, alpha: 0.22 });

        const aY = isoToScreen(x0, y0 + step);
        const bY = isoToScreen(x1, y0 + step);
        this.wingPlotsLayer
          .moveTo(aY.x, aY.y)
          .lineTo(bY.x, bY.y)
          .stroke({ color: strokeColor, width: 1, alpha: 0.22 });
      }

      // Crisp dashed isometric perimeter (Cities: Skylines style)
      drawDashedSegment(this.wingPlotsLayer, tc, rc, strokeColor, 2.2, 0.9, 10);
      drawDashedSegment(this.wingPlotsLayer, rc, bc, strokeColor, 2.2, 0.9, 10);
      drawDashedSegment(this.wingPlotsLayer, bc, lc, strokeColor, 2.2, 0.9, 10);
      drawDashedSegment(this.wingPlotsLayer, lc, tc, strokeColor, 2.2, 0.9, 10);

      // Corner L-brackets for crisp architectural framing
      const tick = 0.85;
      const drawCorner = (gx: number, gy: number, dx: number, dy: number): void => {
        const c = isoToScreen(gx, gy);
        const p1 = isoToScreen(gx + dx * tick, gy);
        const p2 = isoToScreen(gx, gy + dy * tick);
        this.wingPlotsLayer
          .moveTo(p1.x, p1.y)
          .lineTo(c.x, c.y)
          .lineTo(p2.x, p2.y)
          .stroke({ color: strokeColor, width: 3.2, alpha: 0.95 });
      };
      drawCorner(x0, y0, 1, 1);
      drawCorner(x1, y0, -1, 1);
      drawCorner(x1, y1, -1, -1);
      drawCorner(x0, y1, 1, -1);

      // Place clean tappable CTA pill near the inner visible center of the plot
      const pillGx =
        wing.id === 'wing_east'
          ? wing.originGx + 4.4
          : wing.id === 'wing_south'
            ? wing.originGx + 5.6
            : wing.originGx + 5.4;
      const pillGy =
        wing.id === 'wing_east'
          ? wing.originGy + 5.6
          : wing.id === 'wing_south'
            ? wing.originGy + 4.4
            : wing.originGy + 5.4;
      const pillPt = isoToScreen(pillGx, pillGy, 12);

      const bonusParts: string[] = [`+${wing.bonusCabinets} Racks`];
      if (wing.bonusCoolingSlots > 0) bonusParts.push(`+${wing.bonusCoolingSlots} A/C`);
      if (wing.bonusFloorUps > 0) bonusParts.push(`+${wing.bonusFloorUps} SAI`);
      if (wing.bonusFirewalls > 0) bonusParts.push(`+${wing.bonusFirewalls} FW`);

      const pillContainer = new Container();
      const titleText = new Text({
        text: `+ ${wing.shortName} · $${wing.purchaseCost.toLocaleString('en-US')}`,
        style: new TextStyle({
          fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, monospace',
          fontSize: 13.5,
          fontWeight: '700',
          fill: affordable ? 0xf8fafc : 0xcbd5e1,
        }),
      });
      titleText.anchor.set(0.5, 0.5);
      titleText.position.set(0, -6);

      const subText = new Text({
        text: bonusParts.join(' · '),
        style: new TextStyle({
          fontFamily: '"JetBrains Mono", "Fira Code", ui-monospace, monospace',
          fontSize: 10,
          fontWeight: '600',
          fill: affordable ? 0x7dd3fc : 0x94a3b8,
        }),
      });
      subText.anchor.set(0.5, 0.5);
      subText.position.set(0, 10);

      const boxW = Math.max(titleText.width, subText.width) + 22;
      const boxH = 38;
      const bg = new Graphics();
      bg.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 6)
        .fill({ color: affordable ? 0x162638 : 0x1e293b, alpha: 0.94 })
        .stroke({ color: strokeColor, width: 2.2, alpha: 0.98 });
      // Crisp top pixel highlight bevel
      bg.moveTo(-boxW / 2 + 6, -boxH / 2 + 2)
        .lineTo(boxW / 2 - 6, -boxH / 2 + 2)
        .stroke({ color: affordable ? 0x7dd3fc : 0x64748b, width: 1, alpha: 0.6 });

      pillContainer.addChild(bg, titleText, subText);
      pillContainer.position.set(Math.round(pillPt.x), Math.round(pillPt.y));
      this.wingPlotBadgesLayer.addChild(pillContainer);

      this.buyableWingPlots.push({
        wingId: wing.id,
        cost: wing.purchaseCost,
        shortName: wing.shortName,
        originGx: wing.originGx,
        originGy: wing.originGy,
        size: wing.size,
        pillCenter: { x: pillPt.x, y: pillPt.y },
        pillHitW: boxW + 12,
        pillHitH: boxH + 12,
      });
    }
  }

  private drawColdAisleContainment(): void {
    for (const child of this.containmentFloorLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    for (const c of this.containmentBackContainers) {
      this.sortableLayer.removeChild(c);
      c.destroy({ children: true });
    }
    this.containmentBackContainers = [];
    for (const child of this.containmentLayer.removeChildren()) {
      child.destroy({ children: true });
    }

    const state = this.state;
    const layout = this.getLayout();
    const coldAisleUnlocked = Boolean(
      state?.room.hasColdAisleContainment || state?.hasColdAisleContainment,
    );
    const activeClusters = getActiveContainmentClusters(
      layout,
      state?.racks.length ?? 0,
      coldAisleUnlocked,
    );
    if (activeClusters.length === 0) return;

    const drawPixelGlassDoor = (
      target: Graphics,
      pTL: Point2D,
      pBL: Point2D,
      fBL: Point2D,
      fTL: Point2D,
      glassAlpha: number,
    ): void => {
      const poly = [
        Math.round(pTL.x),
        Math.round(pTL.y),
        Math.round(pBL.x),
        Math.round(pBL.y),
        Math.round(fBL.x),
        Math.round(fBL.y),
        Math.round(fTL.x),
        Math.round(fTL.y),
      ];
      // Subtle cyan glazing (alpha <= 0.14) + #18222D sel-out + crisp 1px steel frame
      target
        .poly(poly)
        .fill({ color: 0x38bdf8, alpha: glassAlpha })
        .stroke({ color: PALETTE.pixelInk, width: 2 });
      target.poly(poly).stroke({
        color: PALETTE.trayMetalLight,
        width: 1,
        alpha: 0.92,
      });
      // Center vertical sliding-door mullion (1px steel + sel-out)
      const midTopX = Math.round((pTL.x + pBL.x) * 0.5);
      const midTopY = Math.round((pTL.y + pBL.y) * 0.5);
      const midBotX = Math.round((fTL.x + fBL.x) * 0.5);
      const midBotY = Math.round((fTL.y + fBL.y) * 0.5);
      target
        .moveTo(midTopX, midTopY)
        .lineTo(midBotX, midBotY)
        .stroke({ color: PALETTE.pixelInk, width: 2, alpha: 0.72 });
      target
        .moveTo(midTopX, midTopY)
        .lineTo(midBotX, midBotY)
        .stroke({ color: PALETTE.trayMetalLight, width: 1, alpha: 0.88 });
    };

    const roofTileTex = this.pixelAtlas.getTexture('hw:containment:roof');
    const doorTex = this.pixelAtlas.getTexture('hw:containment:door');

    // Generate two-layer depth-sorted containment AUTOMATICALLY for EVERY active AisleCluster
    for (const cluster of activeClusters) {
      const { gxMin, gxMax, gyMin, gyMax, roofElevation, backZIndex, glassAlpha } =
        cluster.containmentBounds;

      const flTL = isoToScreen(gxMin, gyMin, 0);
      const flTR = isoToScreen(gxMax, gyMin, 0);
      const flBR = isoToScreen(gxMax, gyMax, 0);
      const flBL = isoToScreen(gxMin, gyMax, 0);

      const rfTL = isoToScreen(gxMin, gyMin, roofElevation);
      const rfTR = isoToScreen(gxMax, gyMin, roofElevation);
      const rfBR = isoToScreen(gxMax, gyMax, roofElevation);
      const rfBL = isoToScreen(gxMin, gyMax, roofElevation);

      // 1. Floor-level subtle cool aisle wash strictly beneath all racks and characters
      const floorG = new Graphics();
      floorG
        .poly([flTL.x, flTL.y, flTR.x, flTR.y, flBR.x, flBR.y, flBL.x, flBL.y])
        .fill({ color: PALETTE.cableCyan, alpha: 0.07 });
      this.containmentFloorLayer.addChild(floorG);

      // 2. Depth-sorted rear/interior structure per cluster (naturally occluded by frontRow racks)
      const backLayer = new Container();
      backLayer.zIndex = backZIndex;
      backLayer.eventMode = 'none';
      const backG = new Graphics();
      if (!doorTex) {
        drawPixelGlassDoor(backG, rfTL, rfBL, flBL, flTL, glassAlpha);
      } else {
        const backDoorSp = new Sprite(doorTex);
        backDoorSp.anchor.set(0.5, 0.5);
        backDoorSp.position.set(
          Math.round((rfTL.x + flBL.x) * 0.5),
          Math.round((rfTL.y + flBL.y) * 0.5),
        );
        backLayer.addChild(backDoorSp);
      }
      backG
        .moveTo(Math.round(rfTL.x), Math.round(rfTL.y))
        .lineTo(Math.round(rfTR.x), Math.round(rfTR.y))
        .stroke({ color: PALETTE.pixelInk, width: 2, alpha: 0.85 });
      backG
        .moveTo(Math.round(rfTL.x), Math.round(rfTL.y))
        .lineTo(Math.round(rfTR.x), Math.round(rfTR.y))
        .stroke({ color: PALETTE.trayMetalDark, width: 1, alpha: 0.9 });
      backLayer.addChild(backG);
      this.sortableLayer.addChild(backLayer);
      this.containmentBackContainers.push(backLayer);

      // 3. Exposed right-end sliding glass door depth-sorted at cluster front-right edge
      const frontDoorLayer = new Container();
      frontDoorLayer.zIndex = gxMax + gyMax - 0.1;
      frontDoorLayer.eventMode = 'none';
      if (!doorTex) {
        const frontG = new Graphics();
        drawPixelGlassDoor(frontG, rfTR, rfBR, flBR, flTR, glassAlpha);
        frontDoorLayer.addChild(frontG);
      } else {
        const frontDoorSp = new Sprite(doorTex);
        frontDoorSp.anchor.set(0.5, 0.5);
        frontDoorSp.position.set(
          Math.round((rfTR.x + flBR.x) * 0.5),
          Math.round((rfTR.y + flBR.y) * 0.5),
        );
        frontDoorLayer.addChild(frontDoorSp);
      }
      this.sortableLayer.addChild(frontDoorLayer);
      this.containmentBackContainers.push(frontDoorLayer);

      // 4. Flat glazed skylight roof aligned strictly to rack tops (roofElevation = 104)
      const topG = new Graphics();
      if (roofTileTex) {
        const gxStart = Math.ceil(gxMin);
        const gxEnd = Math.floor(gxMax);
        const gyStart = Math.ceil(gyMin);
        const gyEnd = Math.floor(gyMax);
        for (let gx = gxStart; gx <= gxEnd; gx++) {
          for (let gy = gyStart; gy <= gyEnd; gy++) {
            const tilePt = isoToScreen(gx, gy, roofElevation);
            const tileSp = new Sprite(roofTileTex);
            tileSp.anchor.set(0.5, 0.5);
            tileSp.position.set(Math.round(tilePt.x), Math.round(tilePt.y));
            this.containmentLayer.addChild(tileSp);
          }
        }
      } else {
        const roofPoly = [
          Math.round(rfTL.x),
          Math.round(rfTL.y),
          Math.round(rfTR.x),
          Math.round(rfTR.y),
          Math.round(rfBR.x),
          Math.round(rfBR.y),
          Math.round(rfBL.x),
          Math.round(rfBL.y),
        ];
        topG
          .poly(roofPoly)
          .fill({ color: 0x38bdf8, alpha: glassAlpha })
          .stroke({ color: PALETTE.pixelInk, width: 2 });
        topG.poly(roofPoly).stroke({
          color: PALETTE.trayMetalLight,
          width: 1,
          alpha: 0.92,
        });
      }

      // Discrete perimeter skylight trim rail for crisp alignment with rack tops
      topG
        .poly([
          Math.round(rfTL.x),
          Math.round(rfTL.y),
          Math.round(rfTR.x),
          Math.round(rfTR.y),
          Math.round(rfBR.x),
          Math.round(rfBR.y),
          Math.round(rfBL.x),
          Math.round(rfBL.y),
        ])
        .stroke({ color: PALETTE.trayMetalLight, width: 1, alpha: 0.85 });

      this.containmentLayer.addChild(topG);
    }
  }

  private redrawBackdrop(): void {
    const w = this.viewportW;
    const h = this.viewportH;
    this.bgFill.clear();
    // Deep steel-navy exterior backdrop so the lit CPD island pops like a diorama
    this.bgFill.rect(0, 0, w, h).fill({ color: PALETTE.bgDeep });

    // Subtle concentric studio spotlight bands behind the diorama island (zero filters!)
    this.bgFill
      .ellipse(w * 0.5, h * 0.52, Math.max(w, h) * 0.56, Math.max(w, h) * 0.42)
      .fill({ color: PALETTE.bgMid, alpha: 0.72 });
    this.bgFill
      .ellipse(w * 0.5, h * 0.52, Math.max(w, h) * 0.36, Math.max(w, h) * 0.27)
      .fill({ color: 0x1e3352, alpha: 0.45 });

    // Subtle deep isometric exterior grid lines
    const step = 52;
    for (let x = -h; x < w + h; x += step) {
      this.bgFill
        .moveTo(x, 0)
        .lineTo(x + h * 2, h)
        .stroke({ color: 0x243b5e, width: 1, alpha: 0.28 });
    }

    this.updateAtmosphereOverlays();
  }

  /**
   * Lightweight vector atmosphere overlays (Thermal stress, Electrical voltage-drop wash,
   * Night-blue blackout dimming & red emergency beacon wash — zero GPU filters).
   */
  private updateAtmosphereOverlays(): void {
    const w = this.viewportW;
    const h = this.viewportH;
    const tempC = this.state?.room.temperatureC ?? 22;
    const thermal = getThermalVisual(tempC);

    this.thermalOverlay.clear();
    if (thermal.tintAlpha > 0) {
      this.thermalOverlay
        .rect(0, 0, w, h)
        .fill({ color: thermal.tintColor, alpha: thermal.tintAlpha });
      if (tempC >= 32) {
        const haloAlpha = tempC >= 36 ? 0.14 : 0.08;
        this.thermalOverlay
          .ellipse(w * 0.52, h * 0.46, Math.max(w, h) * 0.36, Math.max(w, h) * 0.24)
          .fill({ color: tempC >= 36 ? 0xf97316 : PALETTE.power, alpha: haloAlpha });
      }
    }

    const isBreakerTripped = Boolean(this.state?.room.isBreakerTripped);
    const isElectricalOverload =
      !isBreakerTripped &&
      this.state !== null &&
      this.state.room.totalPowerWatts > this.state.room.contractedGridWatts + 1e-6;

    this.overloadFlickerOverlay.clear();
    if (isElectricalOverload) {
      this.overloadFlickerOverlay
        .rect(0, 0, w, h)
        .fill({ color: PALETTE.power, alpha: 0.08 });
    }
    this.overloadFlickerOverlay.visible = isElectricalOverload;

    // Deep slate-blue blackout dimming (#091426 alpha 0.50) + subtle red/amber emergency wash
    this.blackoutOverlay.clear();
    this.blackoutOverlay
      .rect(0, 0, w, h)
      .fill({ color: 0x091426, alpha: 0.5 });
    this.blackoutOverlay.visible = isBreakerTripped;

    this.emergencyLightOverlay.clear();
    this.emergencyLightOverlay
      .rect(0, 0, w, h)
      .fill({ color: 0x991b1b, alpha: 0.16 });
    this.emergencyLightOverlay
      .ellipse(w * 0.5, h * 0.34, Math.max(w, h) * 0.44, Math.max(w, h) * 0.3)
      .fill({ color: PALETTE.danger, alpha: 0.18 });
    this.emergencyLightOverlay.visible = isBreakerTripped;
  }

  /**
   * Draws the illuminated 2:1 isometric CPD shell: bright steel-blue raised technical floor,
   * medium-light metallic back walls with glowing overhead LED light strips, wall electrical panel,
   * blast door, overhead cable trays & ventilation ducts.
   */
  private drawIsometricRoomShell(): void {
    const g = this.roomLayer;
    g.clear();

    const layout = this.getLayout();
    const maxGx = layout.maxGx;
    const maxGy = layout.maxGy;
    const unlockedSet = new Set<RoomWingId>(layout.unlockedWings);
    const hasEast = unlockedSet.has('wing_east');
    const hasSouth = unlockedSet.has('wing_south');
    const hasSE = unlockedSet.has('wing_southeast');
    const doorWallGy = layout.doorWallGy;
    const installedCount = this.state?.hardware.length ?? 0;
    const isBreakerTripped = Boolean(this.state?.room.isBreakerTripped);
    const isElectricalOverload =
      !isBreakerTripped &&
      this.state !== null &&
      this.state.room.totalPowerWatts > this.state.room.contractedGridWatts + 1e-6;
    const era = this.state?.currentEra ?? 1;
    const theme = getEraVisualTheme(era);
    const slabDepth = 18;

    const hasWingAt = (gx: number, gy: number): boolean =>
      isTileInCampus(gx, gy, layout);

    // 0. Ambient drop shadow beneath each unlocked wing island
    for (const wingId of layout.unlockedWings) {
      const def = ROOM_WINGS_BY_ID[wingId];
      const x0 = def.originGx - 0.5;
      const y0 = def.originGy - 0.5;
      const x1 = x0 + def.size;
      const y1 = y0 + def.size;
      const tc = isoToScreen(x0, y0);
      const rc = isoToScreen(x1, y0);
      const bc = isoToScreen(x1, y1);
      const lc = isoToScreen(x0, y1);
      g.poly([
        tc.x,
        tc.y + slabDepth + 12,
        rc.x + 10,
        rc.y + slabDepth + 14,
        bc.x,
        bc.y + slabDepth + 16,
        lc.x - 10,
        lc.y + slabDepth + 14,
      ]).fill({ color: PALETTE.pixelInk, alpha: 0.34 });
    }

    // 1. Raised technical floor 3D slab sides ONLY on exposed exterior front edges (+X / +Y)
    for (const wingId of layout.unlockedWings) {
      const def = ROOM_WINGS_BY_ID[wingId];
      const x0 = def.originGx - 0.5;
      const y0 = def.originGy - 0.5;
      const x1 = x0 + def.size;
      const y1 = y0 + def.size;
      const rc = isoToScreen(x1, y0);
      const bc = isoToScreen(x1, y1);
      const lc = isoToScreen(x0, y1);

      const exposeSouth = !hasWingAt(def.originGx + 1, def.originGy + def.size);
      const exposeEast = !hasWingAt(def.originGx + def.size, def.originGy + 1);

      if (exposeSouth) {
        g.poly([
          lc.x,
          lc.y,
          bc.x,
          bc.y,
          bc.x,
          bc.y + slabDepth,
          lc.x,
          lc.y + slabDepth,
        ])
          .fill({ color: theme.floorSlabLeft })
          .stroke({ color: PALETTE.outline, width: 2 });
      }
      if (exposeEast) {
        g.poly([
          bc.x,
          bc.y,
          rc.x,
          rc.y,
          rc.x,
          rc.y + slabDepth,
          bc.x,
          bc.y + slabDepth,
        ])
          .fill({ color: theme.floorSlabRight })
          .stroke({ color: PALETTE.outline, width: 2 });
      }
    }

    // 2. Back-Left Metallic Wall (gx = -0.5, gy = -0.5 .. maxGy - 0.5)
    const topCorner = isoToScreen(-0.5, -0.5);
    const rightCorner = isoToScreen(maxGx - 0.5, -0.5);
    const leftCorner = isoToScreen(-0.5, maxGy - 0.5);

    g.poly([
      topCorner.x,
      topCorner.y - WALL_HEIGHT,
      leftCorner.x,
      leftCorner.y - WALL_HEIGHT,
      leftCorner.x,
      leftCorner.y,
      topCorner.x,
      topCorner.y,
    ])
      .fill({ color: theme.wallLeft })
      .stroke({ color: PALETTE.outline, width: 2 });

    // 3. Back-Right Metallic Wall (gy = -0.5, gx = -0.5 .. maxGx - 0.5)
    g.poly([
      topCorner.x,
      topCorner.y - WALL_HEIGHT,
      rightCorner.x,
      rightCorner.y - WALL_HEIGHT,
      rightCorner.x,
      rightCorner.y,
      topCorner.x,
      topCorner.y,
    ])
      .fill({ color: theme.wallRight })
      .stroke({ color: PALETTE.outline, width: 2 });

    // 3b. Architectural wall thickness caps
    const capT = 8;
    const capOuterTop = isoToScreen(-0.5 - 0.25, -0.5 - 0.25, WALL_HEIGHT);
    const capOuterLeft = isoToScreen(-0.5 - 0.25, maxGy - 0.5, WALL_HEIGHT);
    const capOuterRight = isoToScreen(maxGx - 0.5, -0.5 - 0.25, WALL_HEIGHT);
    g.poly([
      capOuterTop.x,
      capOuterTop.y,
      capOuterLeft.x,
      capOuterLeft.y,
      leftCorner.x,
      leftCorner.y - WALL_HEIGHT,
      topCorner.x,
      topCorner.y - WALL_HEIGHT,
    ])
      .fill({ color: theme.wallCapTop })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    g.poly([
      capOuterTop.x,
      capOuterTop.y,
      capOuterRight.x,
      capOuterRight.y,
      rightCorner.x,
      rightCorner.y - WALL_HEIGHT,
      topCorner.x,
      topCorner.y - WALL_HEIGHT,
    ])
      .fill({ color: theme.wallCapTop })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    g.poly([
      capOuterLeft.x,
      capOuterLeft.y,
      leftCorner.x,
      leftCorner.y - WALL_HEIGHT,
      leftCorner.x,
      leftCorner.y,
      capOuterLeft.x,
      capOuterLeft.y + WALL_HEIGHT + capT * 0.4,
    ])
      .fill({ color: theme.wallRight })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    g.poly([
      capOuterRight.x,
      capOuterRight.y,
      rightCorner.x,
      rightCorner.y - WALL_HEIGHT,
      rightCorner.x,
      rightCorner.y,
      capOuterRight.x,
      capOuterRight.y + WALL_HEIGHT + capT * 0.4,
    ])
      .fill({ color: theme.floorSlabRight })
      .stroke({ color: PALETTE.outline, width: 1.5 });

    // Subtle upper architectural panel seams along both back walls
    for (let i = 1; i < maxGy; i++) {
      const bl = isoToScreen(-0.5, i - 0.5);
      g.moveTo(bl.x, bl.y - WALL_HEIGHT + 8)
        .lineTo(bl.x, bl.y - 8)
        .stroke({ color: theme.wallLeftSeam, width: 1.4, alpha: 0.72 });
    }
    for (let i = 1; i < maxGx; i++) {
      const br = isoToScreen(i - 0.5, -0.5);
      g.moveTo(br.x, br.y - WALL_HEIGHT + 8)
        .lineTo(br.x, br.y - 8)
        .stroke({ color: theme.wallRightSeam, width: 1.4, alpha: 0.72 });
    }

    // Soft upper wall crown light wash
    if (!isBreakerTripped) {
      const washH = 26;
      g.poly([
        topCorner.x,
        topCorner.y - WALL_HEIGHT + 2,
        leftCorner.x,
        leftCorner.y - WALL_HEIGHT + 2,
        leftCorner.x,
        leftCorner.y - WALL_HEIGHT + washH,
        topCorner.x,
        topCorner.y - WALL_HEIGHT + washH,
      ]).fill({ color: 0xf1f5f9, alpha: 0.14 });
      g.poly([
        topCorner.x,
        topCorner.y - WALL_HEIGHT + 2,
        rightCorner.x,
        rightCorner.y - WALL_HEIGHT + 2,
        rightCorner.x,
        rightCorner.y - WALL_HEIGHT + washH,
        topCorner.x,
        topCorner.y - WALL_HEIGHT + washH,
      ]).fill({ color: 0xf1f5f9, alpha: 0.18 });
    }

    // Matte architectural baseboard skirting anchoring walls to floor
    const drawMatteBaseboard = (p0: Point2D, p1: Point2D, h: number): void => {
      g.poly([p0.x, p0.y - h, p1.x, p1.y - h, p1.x, p1.y, p0.x, p0.y])
        .fill({ color: PALETTE.wallBaseboard })
        .stroke({ color: PALETTE.outline, width: 1.8 });
    };
    drawMatteBaseboard(topCorner, leftCorner, 6);
    drawMatteBaseboard(topCorner, rightCorner, 6);

    // High-Security CPD Double Sliding Door fixed on Back-Left Wall of Ala Core (gy = 5.5)
    const doorLeft = isoToScreen(-0.5, doorWallGy + 0.65);
    const doorRight = isoToScreen(-0.5, doorWallGy - 0.65);
    const doorH = 74;
    g.poly([
      doorRight.x,
      doorRight.y - doorH,
      doorLeft.x,
      doorLeft.y - doorH,
      doorLeft.x,
      doorLeft.y,
      doorRight.x,
      doorRight.y,
    ])
      .fill({ color: 0x0b1324 })
      .stroke({ color: PALETTE.outline, width: STROKE_HEAVY });
    g.poly([
      doorRight.x - 2,
      doorRight.y - 12,
      doorLeft.x + 2,
      doorLeft.y - 12,
      doorLeft.x + 2,
      doorLeft.y,
      doorRight.x - 2,
      doorRight.y,
    ]).fill({ color: 0x1e3a5f, alpha: 0.72 });

    // Metallic floor threshold sill plate flush along doorway base
    const sillBL = isoToScreen(-0.5, doorWallGy + 0.68);
    const sillBR = isoToScreen(-0.5, doorWallGy - 0.68);
    const sillFL = isoToScreen(-0.32, doorWallGy + 0.68);
    const sillFR = isoToScreen(-0.32, doorWallGy - 0.68);
    g.poly([
      sillBR.x,
      sillBR.y,
      sillBL.x,
      sillBL.y,
      sillFL.x,
      sillFL.y,
      sillFR.x,
      sillFR.y,
    ])
      .fill({ color: 0x64748b, alpha: 0.85 })
      .stroke({ color: PALETTE.outline, width: 1.6 });

    // Clean RFID reader beside the security door
    const rfidGyL = doorWallGy - 0.82;
    const rfidGyR = doorWallGy - 1.04;
    const rfidBot = 29;
    const rfidTop = 48;
    const rfidDepthGx = -0.43;
    const rFLT = isoToScreen(rfidDepthGx, rfidGyL, rfidTop);
    const rFRT = isoToScreen(rfidDepthGx, rfidGyR, rfidTop);
    const rFLB = isoToScreen(rfidDepthGx, rfidGyL, rfidBot);
    const rFRB = isoToScreen(rfidDepthGx, rfidGyR, rfidBot);
    g.poly([
      rFRT.x,
      rFRT.y,
      rFLT.x,
      rFLT.y,
      rFLB.x,
      rFLB.y,
      rFRB.x,
      rFRB.y,
    ])
      .fill({ color: 0x1e293b })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    const ledDot = isoToScreen(rfidDepthGx, (rfidGyL + rfidGyR) * 0.5, rfidTop - 4);
    g.circle(ledDot.x, ledDot.y, 1.5).fill({ color: PALETTE.ledGreen });

    // Clear tile, conduit, fixture, and tray layers
    for (const child of this.roomTileLayer.removeChildren()) {
      child.destroy();
    }
    this.floorConduitLayer.clear();
    for (const child of this.wallTrayLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    for (const child of this.wallFixtureLayer.removeChildren()) {
      child.destroy();
    }
    for (const child of this.overheadTrayMeshLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    this.overheadTrayRoutes = [];

    // 4. Pixel-Art Raised Technical Floor, Perforated Grates (ALL AisleClusters) & Office Floor
    for (const wingId of layout.unlockedWings) {
      const def = ROOM_WINGS_BY_ID[wingId];
      for (let gx = def.originGx; gx < def.originGx + def.size; gx++) {
        for (let gy = def.originGy; gy < def.originGy + def.size; gy++) {
          const center = isoToScreen(gx, gy);
          const checker = (gx + gy) % 2 === 0;
          const isOffice = isOfficeTileInLayout(gx, gy, layout);
          const isGrate =
            theme.hasColdAisleGrates &&
            isColdAisleGrateTileInLayout(gx, gy, layout);
          const isAisle =
            gx === 2 ||
            gx === 3 ||
            gx === 13 ||
            gx === 14 ||
            gy === 1 ||
            gy === 7 ||
            gy === 12 ||
            gy === 13;

          const spriteId = isOffice
            ? checker
              ? 'floor:office:a'
              : 'floor:office:b'
            : isGrate
              ? `floor:e${era}:grate`
              : isAisle
                ? checker
                  ? `floor:e${era}:a`
                  : `floor:e${era}:b`
                : checker
                  ? `floor:e${era}:zone_a`
                  : `floor:e${era}:zone_b`;

          const tex = this.pixelAtlas.getTexture(spriteId);
          if (tex) {
            const tileSprite = new Sprite(tex);
            tileSprite.anchor.set(0.5, 0.5);
            tileSprite.position.set(Math.round(center.x), Math.round(center.y));
            this.roomTileLayer.addChild(tileSprite);
          } else {
            const fillColor = isOffice
              ? checker
                ? PALETTE.officeTileA
                : PALETTE.officeTileB
              : isGrate
                ? theme.grateBase
                : isAisle
                  ? checker
                    ? theme.floorAisleA
                    : theme.floorAisleB
                  : checker
                    ? theme.floorZoneA
                    : theme.floorZoneB;
            drawIsoDiamond(g, center.x, center.y, HALF_TILE_W, HALF_TILE_H)
              .fill({ color: fillColor })
              .stroke({ color: theme.floorGridLine, width: 1, alpha: 0.9 });
          }
        }
      }
    }

    // 4a. Diaphanous structural openings & expansion joints between unlocked adjacent wings
    const drawStructuralPillar = (gx: number, gy: number, h: number): void => {
      const p = isoToScreen(gx, gy);
      drawIsoBox({
        g,
        cx: p.x,
        cy: p.y,
        halfW: 11,
        halfH: 5.5,
        height: h,
        topColor: theme.wallCapTop,
        leftColor: PALETTE.trayMetalDark,
        rightColor: 0x334155,
        outlineColor: PALETTE.outline,
        strokeWidth: 1.5,
      });
    };
    const drawExpansionJoint = (a: Point2D, b: Point2D): void => {
      this.floorConduitLayer
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: PALETTE.pixelInk, width: 4, alpha: 0.28 });
      this.floorConduitLayer
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ color: PALETTE.trayMetalLight, width: 1.5, alpha: 0.5 });
    };

    if (hasEast) {
      drawExpansionJoint(isoToScreen(11.5, -0.5), isoToScreen(11.5, 11.5));
      drawStructuralPillar(11.5, -0.25, WALL_HEIGHT);
      if (!hasSE) {
        drawStructuralPillar(11.5, 11.2, 26);
      }
    }
    if (hasSouth) {
      drawExpansionJoint(isoToScreen(-0.5, 11.5), isoToScreen(11.5, 11.5));
      drawStructuralPillar(-0.25, 11.5, WALL_HEIGHT);
      if (!hasSE) {
        drawStructuralPillar(11.2, 11.5, 26);
      }
    }
    if (hasSE) {
      drawExpansionJoint(isoToScreen(11.5, 11.5), isoToScreen(11.5, 23.5));
      drawExpansionJoint(isoToScreen(11.5, 11.5), isoToScreen(23.5, 11.5));
      drawStructuralPillar(11.5, 11.5, 26);
    }

    // 4b. Floor Power Bus Conduits per unlocked wing that has power slots
    const cg = this.floorConduitLayer;
    const drawPowerBusForSlots = (slots: readonly { gx: number; gy: number }[]): void => {
      if (slots.length === 0) return;
      const busGy = Math.min(...slots.map((s) => s.gy));
      const busMinGx = Math.min(...slots.map((s) => s.gx));
      const busMaxGx = Math.max(...slots.map((s) => s.gx));
      const busA = isoToScreen(busMinGx, busGy);
      const busB = isoToScreen(busMaxGx + 1.2, busGy);
      cg.moveTo(busA.x, busA.y)
        .lineTo(busB.x, busB.y)
        .stroke({ color: PALETTE.pixelInk, width: 5, alpha: 0.55 });
      cg.moveTo(busA.x, busA.y)
        .lineTo(busB.x, busB.y)
        .stroke({
          color: PALETTE.cableRed,
          width: 2,
          alpha: isBreakerTripped ? 0.4 : 0.78,
        });
      for (const s of slots) {
        if (s.gy === busGy) continue;
        const pFrom = isoToScreen(s.gx, s.gy);
        const pTo = isoToScreen(s.gx, busGy);
        cg.moveTo(pFrom.x, pFrom.y)
          .lineTo(pTo.x, pTo.y)
          .stroke({ color: PALETTE.pixelInk, width: 4, alpha: 0.45 });
        cg.moveTo(pFrom.x, pFrom.y)
          .lineTo(pTo.x, pTo.y)
          .stroke({
            color: 0x3f4e5e,
            width: 1.5,
            alpha: isBreakerTripped ? 0.4 : 0.72,
          });
      }
    };
    for (const wingId of layout.unlockedWings) {
      drawPowerBusForSlots(layout.powerSlots.filter((s) => s.wingId === wingId));
    }

    // Subtle wall-floor Ambient Occlusion strips along full unlocked back walls
    const aoDepth = 0.34;
    const aoLOuter = isoToScreen(-0.5, -0.5);
    const aoLLeft = isoToScreen(-0.5, maxGy - 0.5);
    const aoLInnerLeft = isoToScreen(-0.5 + aoDepth, maxGy - 0.5);
    const aoLInnerTop = isoToScreen(-0.5 + aoDepth, -0.5 + aoDepth);
    g.poly([
      aoLOuter.x, aoLOuter.y,
      aoLLeft.x, aoLLeft.y,
      aoLInnerLeft.x, aoLInnerLeft.y,
      aoLInnerTop.x, aoLInnerTop.y,
    ]).fill({ color: PALETTE.pixelInk, alpha: 0.14 });

    const aoRRight = isoToScreen(maxGx - 0.5, -0.5);
    const aoRInnerRight = isoToScreen(maxGx - 0.5, -0.5 + aoDepth);
    g.poly([
      aoLOuter.x, aoLOuter.y,
      aoRRight.x, aoRRight.y,
      aoRInnerRight.x, aoRInnerRight.y,
      aoLInnerTop.x, aoLInnerTop.y,
    ]).fill({ color: PALETTE.pixelInk, alpha: 0.12 });

    // 4d. Pre-baked Pixel-Art Wall Fixtures (fixed Electrical Panel + wall end fixtures)
    const addWallFixture = (id: string, gx: number, gy: number, elev: number): Point2D => {
      const pt = isoToScreen(gx, gy, elev);
      const tex = this.pixelAtlas.getTexture(id);
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 0.5);
        sp.position.set(Math.round(pt.x), Math.round(pt.y));
        this.wallFixtureLayer.addChild(sp);
      }
      return { x: Math.round(pt.x), y: Math.round(pt.y) };
    };

    const elecFixtureId = isBreakerTripped
      ? 'fixture:elec_panel:tripped'
      : isElectricalOverload
        ? 'fixture:elec_panel:overload'
        : 'fixture:elec_panel:normal';
    const panelPt = addWallFixture(elecFixtureId, layout.electricalPanelGx, -0.44, 40);
    this.electricalPanelPoint = panelPt;
    this.emergencyBeaconPoint = { x: panelPt.x - 6, y: panelPt.y - 10 };
    this.electricalPanelLed.position.set(panelPt.x - 6, panelPt.y - 7);
    this.electricalPanelHitBox = {
      x: panelPt.x - 20,
      y: panelPt.y - 26,
      w: 40,
      h: 52,
    };
    this.electricalPanelHoverGlow.clear();
    this.electricalPanelHoverGlow
      .rect(panelPt.x - 20, panelPt.y - 25, 40, 50)
      .stroke({
        color: isBreakerTripped
          ? PALETTE.danger
          : isElectricalOverload
            ? PALETTE.powerBright
            : PALETTE.selectedGlow,
        width: 3,
        alpha: 0.9,
      });

    addWallFixture(isBreakerTripped ? 'fixture:exit_sign:off' : 'fixture:exit_sign:on', -0.46, doorWallGy, 74);
    addWallFixture('fixture:clock', maxGx - 1.4, -0.46, 74);
    addWallFixture('fixture:extinguisher', maxGx - 1.1, -0.46, 28);
    addWallFixture('fixture:extractor:0', 10.2, -0.46, 52);
    addWallFixture('fixture:extractor:1', -0.46, doorWallGy + 2.0, 62);
    if (hasEast) {
      addWallFixture('fixture:extractor:0', 22.8, -0.46, 52);
    }
    if (hasSouth) {
      addWallFixture('fixture:extractor:1', -0.46, 22.0, 62);
    }

    // 4e. Suspended Overhead Metallic Ladder Cable Trays dynamically spanning ALL unlocked wings
    const activeBundles = Math.max(
      1,
      Math.min(
        4,
        era === 1
          ? installedCount >= 4
            ? 2
            : 1
          : Math.min(4, Math.max(2, theme.overheadCableCount)),
      ),
    );
    const trayGxSpriteId = isBreakerTripped ? 'tray:gx:dim' : `tray:gx:c${activeBundles}`;
    const trayGySpriteId = isBreakerTripped ? 'tray:gy:dim' : `tray:gy:c${activeBundles}`;
    const trayGxTex = this.pixelAtlas.getTexture(trayGxSpriteId);
    const trayGyTex = this.pixelAtlas.getTexture(trayGySpriteId);
    const elbowTex = this.pixelAtlas.getTexture('tray:junction:elbow');
    const endcapGxTex = this.pixelAtlas.getTexture('tray:junction:endcap_gx');
    const endcapGyTex = this.pixelAtlas.getTexture('tray:junction:endcap_gy');
    const riserTex = this.pixelAtlas.getTexture(isBreakerTripped ? 'tray:riser:dim' : 'tray:riser:on');

    const stampLadderRun = (
      target: Container,
      axis: 'gx' | 'gy',
      startGx: number,
      startGy: number,
      tileCount: number,
      elev: number,
      withHangers: boolean,
    ): void => {
      const tex = axis === 'gx' ? trayGxTex : trayGyTex;
      const count = Math.max(1, Math.round(tileCount));
      const bracketsG = withHangers ? new Graphics() : null;

      for (let i = 0; i < count; i++) {
        const segGx = axis === 'gx' ? startGx + i : startGx;
        const segGy = axis === 'gy' ? startGy + i : startGy;
        const p0 = isoToScreen(segGx, segGy, elev);

        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0, 0);
          sp.position.set(
            Math.round(axis === 'gx' ? p0.x : p0.x - 32),
            Math.round(p0.y - 14),
          );
          target.addChild(sp);
        } else {
          const p1 = isoToScreen(
            axis === 'gx' ? segGx + 1 : segGx,
            axis === 'gy' ? segGy + 1 : segGy,
            elev,
          );
          const fg = new Graphics();
          fg.moveTo(p0.x, p0.y - 7)
            .lineTo(p1.x, p1.y - 7)
            .stroke({ color: PALETTE.pixelInk, width: 14 });
          fg.moveTo(p0.x, p0.y - 7)
            .lineTo(p1.x, p1.y - 7)
            .stroke({ color: PALETTE.trayMetalDark, width: 10 });
          target.addChild(fg);
        }

        if (bracketsG && (i === 0 || i % 3 === 0 || i === count - 1)) {
          const anchorGx = axis === 'gx' ? segGx + 0.5 : segGx;
          const anchorGy = axis === 'gy' ? segGy + 0.5 : segGy;
          const hPt = isoToScreen(anchorGx, anchorGy, elev + 14);
          bracketsG
            .moveTo(Math.round(hPt.x), Math.round(hPt.y))
            .lineTo(Math.round(hPt.x), Math.round(hPt.y - 10))
            .stroke({ color: PALETTE.pixelInk, width: 2, alpha: 0.6 });
          bracketsG
            .moveTo(Math.round(hPt.x), Math.round(hPt.y))
            .lineTo(Math.round(hPt.x), Math.round(hPt.y - 10))
            .stroke({ color: PALETTE.trayMetalLight, width: 1, alpha: 0.85 });
        }
      }

      if (bracketsG) {
        target.addChild(bracketsG);
      }
    };

    const stampJunction = (
      target: Container,
      tex: ReturnType<PixelAtlas['getTexture']>,
      gx: number,
      gy: number,
      elev: number,
    ): void => {
      if (!tex) return;
      const pt = isoToScreen(gx, gy, elev + 7);
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(Math.round(pt.x), Math.round(pt.y));
      target.addChild(sp);
    };

    const buildPolylineRoute = (
      points: readonly Point2D[],
      wireColor: number,
    ): OverheadTrayRoute => {
      const segLengths: number[] = [];
      let totalLength = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const seg = Math.hypot(
          points[i + 1].x - points[i].x,
          points[i + 1].y - points[i].y,
        );
        segLengths.push(seg);
        totalLength += seg;
      }
      return {
        points,
        segLengths,
        totalLength: Math.max(1, totalLength),
        wireColor,
      };
    };

    const rackTrayElev = OVERHEAD_TRAY_CONFIG.rackTrayElevation;
    const networkUnits = (this.state?.hardware ?? []).filter(
      (u) =>
        u.category === 'network' &&
        HARDWARE_BY_ID[u.hardwareId].mountType === 'floor',
    );
    const activeFwSlots = layout.networkSlots.slice(
      0,
      Math.max(1, Math.min(layout.networkSlots.length, networkUnits.length)),
    );
    const fwGx = activeFwSlots[0].gx; // 0
    const fwMinGy = Math.min(...activeFwSlots.map((s) => s.gy));
    const fwMaxGy = Math.max(...activeFwSlots.map((s) => s.gy));

    // Vertical multicolor cable risers rising straight from each installed Edge Firewall roof
    for (const fwSlot of activeFwSlots) {
      const roofPt = isoToScreen(fwSlot.gx, fwSlot.gy, 55);
      if (riserTex) {
        const sp = new Sprite(riserTex);
        sp.anchor.set(0.5, 1);
        sp.position.set(Math.round(roofPt.x), Math.round(roofPt.y + 3));
        this.overheadTrayMeshLayer.addChild(sp);
      } else {
        const topPt = isoToScreen(fwSlot.gx, fwSlot.gy, rackTrayElev);
        const fg = new Graphics();
        fg.moveTo(roofPt.x, roofPt.y)
          .lineTo(topPt.x, topPt.y)
          .stroke({ color: PALETTE.pixelInk, width: 5 });
        fg.moveTo(roofPt.x, roofPt.y)
          .lineTo(topPt.x, topPt.y)
          .stroke({ color: TRAY_WIRE_COLORS[0], width: 2 });
        this.overheadTrayMeshLayer.addChild(fg);
      }
    }

    const activeRackSlots = layout.rackSlots.slice(
      0,
      Math.min(layout.rackSlots.length, this.state?.racks.length ?? 0),
    );
    const routes: OverheadTrayRoute[] = [];

    if (activeRackSlots.length > 0) {
      const westSpineGx = 3;
      const eastSpineGx = 14;
      const westSlots = activeRackSlots.filter((s) => s.gx < 12);
      const eastSlots = activeRackSlots.filter((s) => s.gx >= 12);

      const allRowGys = Array.from(
        new Set(activeRackSlots.map((s) => s.gy + OVERHEAD_TRAY_CONFIG.rowGyOffset)),
      ).sort((a, b) => a - b);
      const westRowGys = Array.from(
        new Set(westSlots.map((s) => s.gy + OVERHEAD_TRAY_CONFIG.rowGyOffset)),
      ).sort((a, b) => a - b);
      const eastRowGys = Array.from(
        new Set(eastSlots.map((s) => s.gy + OVERHEAD_TRAY_CONFIG.rowGyOffset)),
      ).sort((a, b) => a - b);

      const firstRowGy = allRowGys[0];
      const lastWestRowGy = westRowGys[westRowGys.length - 1] ?? firstRowGy;

      // 1. Feeder tray directly above Core Edge Firewalls
      const feederMinGy = Math.min(fwMinGy, firstRowGy);
      const feederMaxGy = Math.max(
        ...activeFwSlots.filter((s) => s.gy < 12).map((s) => s.gy),
        firstRowGy,
      );
      if (feederMaxGy > feederMinGy) {
        stampLadderRun(
          this.overheadTrayMeshLayer,
          'gy',
          fwGx,
          feederMinGy,
          Math.max(1, Math.round(feederMaxGy - feederMinGy)),
          rackTrayElev,
          true,
        );
      }

      // 2. Horizontal overhead bridge straight from Core Firewall feeder tray -> West spine (gx = 3)
      stampLadderRun(
        this.overheadTrayMeshLayer,
        'gx',
        fwGx,
        firstRowGy,
        Math.max(1, Math.round(westSpineGx - fwGx)),
        rackTrayElev,
        true,
      );
      stampJunction(this.overheadTrayMeshLayer, elbowTex, fwGx, firstRowGy, rackTrayElev);

      // 3. West spine connecting ALL active West rows (Core & South)
      const westSpineMaxGy = Math.max(lastWestRowGy, eastRowGys[0] ?? firstRowGy);
      if (westSpineMaxGy > firstRowGy) {
        stampLadderRun(
          this.overheadTrayMeshLayer,
          'gy',
          westSpineGx,
          firstRowGy,
          Math.max(1, Math.round(westSpineMaxGy - firstRowGy)),
          rackTrayElev,
          true,
        );
      }

      // South firewall bridge into West spine if South firewalls are installed
      const southFws = activeFwSlots.filter((s) => s.gy >= 12);
      if (southFws.length > 0) {
        const sFwMinGy = Math.min(...southFws.map((s) => s.gy));
        const sFwMaxGy = Math.max(...southFws.map((s) => s.gy));
        if (sFwMaxGy > sFwMinGy) {
          stampLadderRun(
            this.overheadTrayMeshLayer,
            'gy',
            fwGx,
            sFwMinGy,
            Math.max(1, Math.round(sFwMaxGy - sFwMinGy)),
            rackTrayElev,
            true,
          );
        }
        const sRowGy =
          westRowGys.find((gy) => gy >= 12) ?? sFwMinGy;
        stampLadderRun(
          this.overheadTrayMeshLayer,
          'gx',
          fwGx,
          sRowGy,
          Math.max(1, Math.round(westSpineGx - fwGx)),
          rackTrayElev,
          true,
        );
        stampJunction(this.overheadTrayMeshLayer, elbowTex, fwGx, sRowGy, rackTrayElev);
      }

      // 4. Horizontal ladder run over every active West rack row
      for (const rowGy of westRowGys) {
        const rowSlots = westSlots.filter(
          (s) => Math.abs(s.gy + OVERHEAD_TRAY_CONFIG.rowGyOffset - rowGy) < 0.05,
        );
        const rowEndGx = Math.max(...rowSlots.map((s) => s.gx));
        const hasSameEastRow = eastRowGys.some((eg) => Math.abs(eg - rowGy) < 0.05);
        const endGx = hasSameEastRow ? eastSpineGx : rowEndGx;
        stampLadderRun(
          this.overheadTrayMeshLayer,
          'gx',
          westSpineGx,
          rowGy,
          Math.max(1, Math.round(endGx - westSpineGx)),
          rackTrayElev,
          true,
        );
        stampJunction(this.overheadTrayMeshLayer, elbowTex, westSpineGx, rowGy, rackTrayElev);
        if (!hasSameEastRow) {
          stampJunction(this.overheadTrayMeshLayer, endcapGxTex, rowEndGx, rowGy, rackTrayElev);
        }
      }

      // 5. East spine & horizontal runs over every active East/SE rack row
      if (eastRowGys.length > 0) {
        const eastFirstGy = eastRowGys[0];
        const eastLastGy = eastRowGys[eastRowGys.length - 1];
        // If no West row already bridged at eastFirstGy, draw a direct bridge from westSpineGx
        if (!westRowGys.some((wg) => Math.abs(wg - eastFirstGy) < 0.05)) {
          stampLadderRun(
            this.overheadTrayMeshLayer,
            'gx',
            westSpineGx,
            eastFirstGy,
            Math.max(1, Math.round(eastSpineGx - westSpineGx)),
            rackTrayElev,
            true,
          );
          stampJunction(this.overheadTrayMeshLayer, elbowTex, westSpineGx, eastFirstGy, rackTrayElev);
        }
        if (eastLastGy > eastFirstGy) {
          stampLadderRun(
            this.overheadTrayMeshLayer,
            'gy',
            eastSpineGx,
            eastFirstGy,
            Math.max(1, Math.round(eastLastGy - eastFirstGy)),
            rackTrayElev,
            true,
          );
        }
        for (const rowGy of eastRowGys) {
          const rowSlots = eastSlots.filter(
            (s) => Math.abs(s.gy + OVERHEAD_TRAY_CONFIG.rowGyOffset - rowGy) < 0.05,
          );
          const rowEndGx = Math.max(...rowSlots.map((s) => s.gx));
          stampLadderRun(
            this.overheadTrayMeshLayer,
            'gx',
            eastSpineGx,
            rowGy,
            Math.max(1, Math.round(rowEndGx - eastSpineGx)),
            rackTrayElev,
            true,
          );
          stampJunction(this.overheadTrayMeshLayer, elbowTex, eastSpineGx, rowGy, rackTrayElev);
          stampJunction(this.overheadTrayMeshLayer, endcapGxTex, rowEndGx, rowGy, rackTrayElev);
        }
      }

      // 6. Organic 3-strand pixel cable waterfalls dropping into EVERY active rack roof grommet
      for (let i = 0; i < activeRackSlots.length; i++) {
        const slot = activeRackSlots[i];
        const drop = computeRackRoofDropPoint(slot.gx, slot.gy);
        const wireIdx = i % activeBundles;
        const dropTex = this.pixelAtlas.getTexture(
          isBreakerTripped ? 'tray:drop:dim' : `tray:drop:${wireIdx}`,
        );
        if (dropTex) {
          const sp = new Sprite(dropTex);
          sp.anchor.set(0.5, 1);
          sp.position.set(
            Math.round(drop.roofLanding.x),
            Math.round(drop.roofLanding.y + 2),
          );
          this.overheadTrayMeshLayer.addChild(sp);
        }

        const wireYOffset = TRAY_WIRE_ROWS[wireIdx] - 14;
        const rowGy = slot.gy + OVERHEAD_TRAY_CONFIG.rowGyOffset;
        const fwStart = isoToScreen(fwGx, fwMinGy, rackTrayElev);
        const fwBridge = isoToScreen(fwGx, firstRowGy, rackTrayElev);
        const spineEntry = isoToScreen(westSpineGx, firstRowGy, rackTrayElev);
        const spineTurn = isoToScreen(westSpineGx, rowGy, rackTrayElev);
        const dropTopPt = isoToScreen(slot.gx, rowGy, rackTrayElev);
        const pts: Point2D[] = [
          { x: fwStart.x, y: fwStart.y + wireYOffset },
          { x: fwBridge.x, y: fwBridge.y + wireYOffset },
          { x: spineEntry.x, y: spineEntry.y + wireYOffset },
          ...(Math.abs(rowGy - firstRowGy) > 0.05
            ? [{ x: spineTurn.x, y: spineTurn.y + wireYOffset }]
            : []),
          { x: dropTopPt.x, y: dropTopPt.y + wireYOffset },
          { x: drop.roofLanding.x, y: drop.roofLanding.y - 1 },
        ];
        routes.push(buildPolylineRoute(pts, TRAY_WIRE_COLORS[wireIdx]));
      }
    } else if (fwMaxGy > fwMinGy) {
      stampLadderRun(
        this.overheadTrayMeshLayer,
        'gy',
        fwGx,
        fwMinGy,
        Math.max(1, Math.round(fwMaxGy - fwMinGy)),
        rackTrayElev,
        true,
      );
      stampJunction(this.overheadTrayMeshLayer, endcapGyTex, fwGx, fwMaxGy, rackTrayElev);
    }

    this.overheadTrayRoutes = routes;

    // Delivery Reception Zone pad beside the fixed CPD Blast Door
    const recTop = isoToScreen(0.1, doorWallGy - 1.2);
    const recRight = isoToScreen(2.1, doorWallGy - 1.2);
    const recBot = isoToScreen(2.1, doorWallGy + 1.2);
    const recLeft = isoToScreen(0.1, doorWallGy + 1.2);
    g.poly([
      recTop.x,
      recTop.y,
      recRight.x,
      recRight.y,
      recBot.x,
      recBot.y,
      recLeft.x,
      recLeft.y,
    ])
      .fill({ color: PALETTE.power, alpha: 0.08 })
      .stroke({ color: PALETTE.power, width: 1.5, alpha: 0.45 });

    // Exterior perimeter outline around each unlocked wing (omitting shared internal seams!)
    for (const wingId of layout.unlockedWings) {
      const def = ROOM_WINGS_BY_ID[wingId];
      const x0 = def.originGx - 0.5;
      const y0 = def.originGy - 0.5;
      const x1 = x0 + def.size;
      const y1 = y0 + def.size;
      const tc = isoToScreen(x0, y0);
      const rc = isoToScreen(x1, y0);
      const bc = isoToScreen(x1, y1);
      const lc = isoToScreen(x0, y1);

      if (!hasWingAt(def.originGx + 1, def.originGy - 1)) {
        g.moveTo(tc.x, tc.y).lineTo(rc.x, rc.y).stroke({ color: PALETTE.outline, width: 2 });
      }
      if (!hasWingAt(def.originGx + def.size, def.originGy + 1)) {
        g.moveTo(rc.x, rc.y).lineTo(bc.x, bc.y).stroke({ color: PALETTE.outline, width: 2 });
      }
      if (!hasWingAt(def.originGx + 1, def.originGy + def.size)) {
        g.moveTo(bc.x, bc.y).lineTo(lc.x, lc.y).stroke({ color: PALETTE.outline, width: 2 });
      }
      if (!hasWingAt(def.originGx - 1, def.originGy + 1)) {
        g.moveTo(lc.x, lc.y).lineTo(tc.x, tc.y).stroke({ color: PALETTE.outline, width: 2 });
      }
    }

    // Render buyable adjacent wing blueprint plots (Cities: Skylines style)
    this.drawBuyableWingPlots();
  }

  /**
   * Maps every purchased HardwareInstance & PendingDelivery onto its deterministic isometric slot,
   * marks empty slots with clean subtle dashed lines, tracks pop/squash-stretch spawns, and draws cables.
   */
  private drawMachinesAndCables(): void {
    // Keep persistent containment containers, animated characters & staged install crate safe
    const toRemove = this.sortableLayer.children.filter(
      (child) =>
        !this.containmentBackContainers.includes(child) &&
        child !== this.engineerSprite.container &&
        child !== this.courierSprite.container &&
        child !== this.stagedInstallCrate &&
        !this.crewSprites.some((c) => c.sprite.container === child),
    );
    for (const child of toRemove) {
      this.sortableLayer.removeChild(child);
      child.destroy({ children: true });
    }
    for (const child of this.slotHintLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    for (const child of this.machineBadgeLayer.removeChildren()) {
      child.destroy({ children: true });
    }

    const elevateMachineBadges = (handle: IsoMachineHandle): void => {
      const moveBadge = (badge: Container | undefined, zOffset: number): void => {
        if (!badge) return;
        const worldX = handle.container.x + badge.x;
        const worldY = handle.container.y + badge.y;
        badge.parent?.removeChild(badge);
        badge.position.set(Math.round(worldX), Math.round(worldY));
        badge.zIndex = handle.zIndex + zOffset;
        this.machineBadgeLayer.addChild(badge);
      };
      moveBadge(handle.labelBadge, 0.2);
      moveBadge(handle.secondaryBadge, 0.1);
      if (handle.kind !== 'doorCrate') {
        moveBadge(handle.alertBadge, 0.3);
      }
    };

    this.cableLayer.clear();
    this.machineHandles = [];
    this.machineById.clear();
    this.doorCrateById.clear();
    this.doorCrateTileById.clear();
    this.deliveryDestTileById.clear();
    this.blockedTiles.clear();
    this.serverPacketTargets = [];
    this.tacticalSources = [];
    this.upsWorldPoints = [];

    const state = this.state;
    const layout = this.getLayout();
    const expansionCfg = computeCampusCapacity(layout.unlockedWings);
    const tempC = state?.room.temperatureC ?? 22;

    // 1. Always render starter DevOps Desk inside the active RoomLayout office
    const installedCount = state?.hardware.length ?? 0;
    this.deskHandle = buildDevOpsDeskSprite({
      gx: layout.deskTile.gx,
      gy: layout.deskTile.gy,
      installedCount,
      atlas: this.pixelAtlas,
      styles: this.spriteStyles,
    });
    if (this.deskHandle.monitorGlow) {
      this.deskHandle.monitorGlow.visible = this.debugMode;
    }
    this.sortableLayer.addChild(this.deskHandle.container);
    elevateMachineBadges(this.deskHandle);
    if (this.deskHandle.extraContainers) {
      for (const extra of this.deskHandle.extraContainers) {
        this.sortableLayer.addChild(extra);
      }
    }
    this.blockedTiles.add(tileKey(layout.deskTile.gx, layout.deskTile.gy));

    // 1b. Progressive Era 1-4 DevOps Office & Breakroom pixel-art props (Decision D4)
    const currentEra = state?.currentEra ?? 1;
    const officeProps = getOfficePropPlacements(layout);
    for (const prop of officeProps) {
      if (prop.minEra > currentEra) continue;
      const propTex = this.pixelAtlas.getTexture(prop.spriteId);
      if (!propTex) continue;
      const propPt = isoToScreen(prop.gx, prop.gy);
      const propSp = new Sprite(propTex);
      propSp.anchor.set(0.5, 0.84);
      const yOffset = prop.id === 'whiteboard' ? -12 : 0;
      propSp.position.set(Math.round(propPt.x), Math.round(propPt.y + yOffset));
      propSp.zIndex = prop.gx + prop.gy + prop.zOffset;
      this.sortableLayer.addChild(propSp);
      if (prop.blocksTile) {
        this.blockedTiles.add(tileKey(prop.gx, prop.gy));
      }
    }

    // 1c. Depth-sorted 3D cutaway DevOps Office partition walls (above roomTileLayer!)
    if (state) {
      this.addOfficeCutawayWallsToSortableLayer(state, layout);
    }

    if (!state) return;

    const incidentHardwareIds = new Set(
      state.activeIncidents
        .map((inc) => inc.targetHardwareId)
        .filter((id): id is string => id !== null),
    );
    const hasTrafficSpike = state.activeIncidents.some(
      (inc) => inc.incidentId === 'inc_traffic_spike',
    );
    const rateLimitActive = state.traffic.rateLimitRemainingTicks > 0;

    // Partition owned hardware by physical zone (deterministic order by purchase/id)
    // Perimeter Firewalls (floor) render on layout.networkSlots; ToR switches (rack_tor) render inside 5U cabinets.
    // Floor Centralized UPS (power_zone) renders on layout.powerSlots; 2U Rack UPS (rack) renders inside 5U cabinets.
    const networkUnits = state.hardware.filter(
      (u) =>
        u.category === 'network' &&
        HARDWARE_BY_ID[u.hardwareId].mountType === 'floor',
    );
    const coolingUnits = state.hardware.filter((u) => u.category === 'cooling');
    const computeUnits = state.hardware.filter((u) => u.category === 'compute');
    const powerUnits = state.hardware.filter(
      (u) =>
        u.category === 'power' &&
        HARDWARE_BY_ID[u.hardwareId].mountType === 'power_zone',
    );

    const pendingNetwork = state.pendingDeliveries.filter((d) => {
      const spec = HARDWARE_BY_ID[d.hardwareId];
      return spec.category === 'network' && spec.mountType === 'floor';
    });
    const pendingCooling = state.pendingDeliveries.filter(
      (d) => HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
    );
    const pendingCompute = state.pendingDeliveries.filter(
      (d) => HARDWARE_BY_ID[d.hardwareId].category === 'compute',
    );
    const pendingPower = state.pendingDeliveries.filter((d) => {
      const spec = HARDWARE_BY_ID[d.hardwareId];
      return spec.category === 'power' && spec.mountType === 'power_zone';
    });

    const occupiedSlotKeys = new Set<string>();
    const currentEntityKeys = new Set<string>();

    const registerMachine = (handle: IsoMachineHandle): void => {
      this.sortableLayer.addChild(handle.container);
      elevateMachineBadges(handle);
      this.machineHandles.push(handle);
      if (handle.hardwareInstanceId !== null) {
        this.machineById.set(handle.hardwareInstanceId, handle);
      }
      occupiedSlotKeys.add(tileKey(handle.gx, handle.gy));
      // Floor-standing objects block walking; wall A/C, reserved slots, and door reception crates keep aisles clear
      if (
        handle.kind !== 'ac' &&
        handle.kind !== 'doorCrate' &&
        handle.kind !== 'reservedSlot'
      ) {
        this.blockedTiles.add(tileKey(handle.gx, handle.gy));
      }

      currentEntityKeys.add(handle.entityKey);
      if (
        this.hasInitializedKnownEntities &&
        !this.knownEntityKeys.has(handle.entityKey) &&
        handle.kind !== 'doorCrate'
      ) {
        // Brand-new purchase or newly delivered machine -> trigger juicy pop squash & stretch!
        this.spawnPopTimers.set(handle.entityKey, 0);
        for (let k = 0; k < 3; k++) {
          this.spawnFxParticle({
            x: handle.packetAnchor.x + (this.nextPseudoRand() - 0.5) * 28,
            y: handle.packetAnchor.y + 12,
            vx: (this.nextPseudoRand() - 0.5) * 48,
            vy: -24 - this.nextPseudoRand() * 24,
            tint: PALETTE.compute,
            maxLife: 0.45,
            startScale: 0.75,
            endScale: 0.1,
          });
        }
      }
    };

    const maxFirewalls = Math.min(
      layout.networkSlots.length,
      expansionCfg.maxFirewalls,
    );
    const maxCoolingSlots = Math.min(
      layout.coolingSlots.length,
      expansionCfg.maxCoolingSlots,
    );
    const maxCabinets = Math.min(
      layout.rackSlots.length,
      expansionCfg.maxCabinets,
    );
    const maxFloorUps = Math.min(
      layout.powerSlots.length,
      expansionCfg.maxFloorUps,
    );

    // 2. Perimeter Firewall / Edge Router Ingress Zone (gx = 0, Back-Left demarcation wall)
    this.switchPacketPoints = [];
    const hasMultipleEdges =
      networkUnits.length > 1 || pendingNetwork.length > 0;
    for (let i = 0; i < networkUnits.length && i < maxFirewalls; i++) {
      const unit = networkUnits[i];
      const slot = layout.networkSlots[i];
      const spec = HARDWARE_BY_ID[unit.hardwareId];
      const baseMaxRps = spec.specs.kind === 'network' ? spec.specs.maxRps : 600;
      const maxRps =
        unit.effectiveRps > 0 ? Math.round(unit.effectiveRps) : baseMaxRps;
      const handle = buildIsoNetworkFirewallSprite({
        unit,
        gx: slot.gx,
        gy: slot.gy,
        routedRps: unit.servedRps,
        maxRps,
        badgePlacement: i === 0 && hasMultipleEdges ? 'top' : 'bottom',
        rateLimitActive,
        hasTrafficSpike,
        isSelected:
          this.selectedRackId === null && unit.id === this.selectedHardwareId,
        hasIncident: incidentHardwareIds.has(unit.id),
        atlas: this.pixelAtlas,
        styles: this.spriteStyles,
      });
      registerMachine(handle);
      this.tacticalSources.push({
        id: unit.id,
        kind: 'network',
        label: slot.label,
        gx: slot.gx,
        gy: slot.gy,
        anchor: handle.packetAnchor,
        units: [unit],
      });
      if (handle.isOperational) {
        this.switchPacketPoints.push(handle.packetAnchor);
      }
    }
    for (let i = 0; i < pendingNetwork.length; i++) {
      const slot = layout.networkSlots[networkUnits.length + i];
      if (!slot || networkUnits.length + i >= maxFirewalls) break;
      const del = pendingNetwork[i];
      this.deliveryDestTileById.set(del.id, {
        gx: slot.gx,
        gy: slot.gy,
        isRack: false,
        isWallAc: false,
      });
      registerMachine(
        buildIsoDeliveryCrateSprite({
          delivery: del,
          gx: slot.gx,
          gy: slot.gy,
          isWallAc: false,
          styles: this.spriteStyles,
        }),
      );
    }

    // 3. Wall-Mounted Split A/C Zone (gy = 0, scales with roomExpansionLevel)
    for (let i = 0; i < coolingUnits.length && i < maxCoolingSlots; i++) {
      const unit = coolingUnits[i];
      const slot = layout.coolingSlots[i];
      const handle = buildIsoWallAcSprite({
        unit,
        gx: slot.gx,
        gy: slot.gy,
        roomTempC: tempC,
        isSelected:
          this.selectedRackId === null && unit.id === this.selectedHardwareId,
        hasIncident: incidentHardwareIds.has(unit.id),
        atlas: this.pixelAtlas,
        styles: this.spriteStyles,
      });
      registerMachine(handle);
      this.tacticalSources.push({
        id: unit.id,
        kind: 'ac',
        label: slot.label,
        gx: slot.gx,
        gy: slot.gy,
        anchor: handle.packetAnchor,
        units: [unit],
      });
    }
    for (let i = 0; i < pendingCooling.length; i++) {
      const slot = layout.coolingSlots[coolingUnits.length + i];
      if (!slot || coolingUnits.length + i >= maxCoolingSlots) break;
      const del = pendingCooling[i];
      this.deliveryDestTileById.set(del.id, {
        gx: slot.gx,
        gy: slot.gy,
        isRack: false,
        isWallAc: true,
      });
      registerMachine(
        buildIsoDeliveryCrateSprite({
          delivery: del,
          gx: slot.gx,
          gy: slot.gy,
          isWallAc: true,
          styles: this.spriteStyles,
        }),
      );
    }

    // 4. Central 5U Rack Cabinets (scales up to 16 racks across multi-aisle CPD at level 3)
    const mountedComputeIds = new Set<string>();
    const rackPendingIds = new Set<string>();

    for (let i = 0; i < state.racks.length && i < maxCabinets; i++) {
      const rack = state.racks[i];
      const slot = layout.rackSlots[i];
      const mountedUnits = state.hardware.filter((u) => u.rackId === rack.id);
      const mountedCompute = mountedUnits.filter((u) => u.category === 'compute');
      for (const u of mountedCompute) {
        mountedComputeIds.add(u.id);
      }

      const rackPending = state.pendingDeliveries.filter(
        (d) => d.targetRackId === rack.id,
      );
      for (const d of rackPending) {
        rackPendingIds.add(d.id);
        this.deliveryDestTileById.set(d.id, {
          gx: slot.gx,
          gy: slot.gy,
          isRack: true,
          isWallAc: false,
        });
      }

      // Prioritize any mounted unit with an incident (ToR, server, or Rack UPS) or awaiting install
      const primaryTarget =
        mountedUnits.find((u) => incidentHardwareIds.has(u.id)) ??
        mountedUnits.find((u) => u.status === 'AWAITING_INSTALL') ??
        mountedCompute[0] ??
        mountedUnits[0] ??
        null;

      const rackHasIncident = mountedUnits.some((u) =>
        incidentHardwareIds.has(u.id),
      );
      let rackIncidentKind: IncidentVisualKind | null = null;
      for (const u of mountedUnits) {
        const kind = resolveIncidentVisualKind(u);
        if (kind !== null) {
          rackIncidentKind = kind;
          if (incidentHardwareIds.has(u.id)) break;
        }
      }

      const isSelected =
        this.selectedRackId === rack.id ||
        (this.selectedRackId === null &&
          this.selectedHardwareId !== null &&
          mountedUnits.some((u) => u.id === this.selectedHardwareId));

      const cabinetHandle = buildIsoRackCabinet5uSprite({
        rack,
        rackNumber: i + 1,
        mountedUnits,
        pendingDeliveries: rackPending,
        primaryHardwareId: primaryTarget?.id ?? null,
        gx: slot.gx,
        gy: slot.gy,
        isSelected,
        hasIncident: rackHasIncident,
        incidentKind: rackIncidentKind,
        ecoModeActive: state.room.ecoModeActive,
        isBreakerTripped: state.room.isBreakerTripped,
        atlas: this.pixelAtlas,
        styles: this.spriteStyles,
      });
      registerMachine(cabinetHandle);
      this.tacticalSources.push({
        id: rack.id,
        kind: 'rack',
        label: `R${i + 1}`,
        gx: slot.gx,
        gy: slot.gy,
        anchor: cabinetHandle.packetAnchor,
        units: mountedUnits,
      });

      // Map EVERY mounted unit (ToR switch, compute server, 2U Rack UPS) to its cabinet handle
      // so engineer pathing & floating repair feedback target this cabinet cleanly
      let newlyMountedUnit = false;
      for (const u of mountedUnits) {
        this.machineById.set(u.id, cabinetHandle);
        const unitKey = `rack_unit_${u.id}`;
        currentEntityKeys.add(unitKey);
        if (
          this.hasInitializedKnownEntities &&
          !this.knownEntityKeys.has(unitKey)
        ) {
          newlyMountedUnit = true;
        }
      }
      if (newlyMountedUnit) {
        this.spawnPopTimers.set(cabinetHandle.entityKey, 0);
        for (let k = 0; k < 3; k++) {
          this.spawnFxParticle({
            x: cabinetHandle.packetAnchor.x + (this.nextPseudoRand() - 0.5) * 28,
            y: cabinetHandle.packetAnchor.y + 8,
            vx: (this.nextPseudoRand() - 0.5) * 44,
            vy: -22 - this.nextPseudoRand() * 24,
            tint: PALETTE.computeBright,
            maxLife: 0.45,
            startScale: 0.75,
            endScale: 0.1,
          });
        }
      }

      // Only send animated traffic packets to racks with an operational ToR switch and active servers
      if (
        rack.hasOperationalTor &&
        mountedCompute.some(
          (u) => u.isPoweredOn && u.status !== 'OFFLINE_MANUAL',
        )
      ) {
        this.serverPacketTargets.push(cabinetHandle.packetAnchor);
      }
    }

    // Any standalone floor compute units (e.g., hw_tower_recycled with rackId === null) render on layout.towerSlots
    const standaloneCompute = computeUnits.filter(
      (u) => !mountedComputeIds.has(u.id),
    );
    const maxFloorTowers = Math.min(
      layout.towerSlots.length,
      expansionCfg.maxFloorTowers,
    );
    const freeStandaloneSlots = layout.towerSlots
      .slice(0, maxFloorTowers)
      .filter((s) => !occupiedSlotKeys.has(tileKey(s.gx, s.gy)));
    for (
      let i = 0;
      i < standaloneCompute.length && i < freeStandaloneSlots.length;
      i++
    ) {
      const unit = standaloneCompute[i];
      const slot = freeStandaloneSlots[i];
      const isSelected =
        this.selectedRackId === null && unit.id === this.selectedHardwareId;
      const hasIncident = incidentHardwareIds.has(unit.id);
      const handle =
        unit.hardwareId === 'hw_tower_recycled'
          ? buildIsoTowerSprite({
              unit,
              gx: slot.gx,
              gy: slot.gy,
              isSelected,
              hasIncident,
              ecoModeActive: state.room.ecoModeActive,
              atlas: this.pixelAtlas,
              styles: this.spriteStyles,
            })
          : buildIsoRackServerSprite({
              unit,
              gx: slot.gx,
              gy: slot.gy,
              isSelected,
              hasIncident,
              ecoModeActive: state.room.ecoModeActive,
              atlas: this.pixelAtlas,
              styles: this.spriteStyles,
            });
      registerMachine(handle);
      this.tacticalSources.push({
        id: unit.id,
        kind: 'tower',
        label: slot.label,
        gx: slot.gx,
        gy: slot.gy,
        anchor: handle.packetAnchor,
        units: [unit],
      });
      if (unit.isPoweredOn && unit.status !== 'OFFLINE_MANUAL') {
        this.serverPacketTargets.push(handle.packetAnchor);
      }
    }

    const standalonePendingCompute = pendingCompute.filter(
      (d) => !rackPendingIds.has(d.id),
    );
    for (let i = 0; i < standalonePendingCompute.length; i++) {
      const slot = freeStandaloneSlots[standaloneCompute.length + i];
      if (!slot) break;
      const del = standalonePendingCompute[i];
      this.deliveryDestTileById.set(del.id, {
        gx: slot.gx,
        gy: slot.gy,
        isRack: false,
        isWallAc: false,
      });
      registerMachine(
        buildIsoDeliveryCrateSprite({
          delivery: del,
          gx: slot.gx,
          gy: slot.gy,
          isWallAc: false,
          styles: this.spriteStyles,
        }),
      );
    }

    // 5. External Floor Power Zone (Centralized Floor UPS / Yellow Industrial Generators, scales with roomExpansionLevel)
    for (let i = 0; i < powerUnits.length && i < maxFloorUps; i++) {
      const unit = powerUnits[i];
      const slot = layout.powerSlots[i];
      const handle = buildIsoUpsSprite({
        unit,
        gx: slot.gx,
        gy: slot.gy,
        isSelected:
          this.selectedRackId === null && unit.id === this.selectedHardwareId,
        hasIncident: incidentHardwareIds.has(unit.id),
        isBreakerTripped: state.room.isBreakerTripped,
        atlas: this.pixelAtlas,
        styles: this.spriteStyles,
      });
      registerMachine(handle);
      this.tacticalSources.push({
        id: unit.id,
        kind: 'ups',
        label: slot.label,
        gx: slot.gx,
        gy: slot.gy,
        anchor: handle.packetAnchor,
        units: [unit],
      });
      if (unit.isPoweredOn) {
        this.upsWorldPoints.push(handle.packetAnchor);
      }
    }
    for (let i = 0; i < pendingPower.length; i++) {
      const slot = layout.powerSlots[powerUnits.length + i];
      if (!slot || powerUnits.length + i >= maxFloorUps) break;
      const del = pendingPower[i];
      this.deliveryDestTileById.set(del.id, {
        gx: slot.gx,
        gy: slot.gy,
        isRack: false,
        isWallAc: false,
      });
      registerMachine(
        buildIsoDeliveryCrateSprite({
          delivery: del,
          gx: slot.gx,
          gy: slot.gy,
          isWallAc: false,
          styles: this.spriteStyles,
        }),
      );
    }

    // 5b. Reception Door Crates (DELIVERED_AT_DOOR + INSTALLING boxes not yet picked up by DevOps)
    const doorDeliveries = state.pendingDeliveries.filter(
      (d) =>
        d.status === 'DELIVERED_AT_DOOR' ||
        (d.status === 'INSTALLING' && !this.pickedUpDeliveryIds.has(d.id)),
    );
    for (let i = 0; i < doorDeliveries.length; i++) {
      const delivery = doorDeliveries[i];
      const recSlot = getReceptionSlotPosition(i, layout.doorReceptionSlots);
      const crateHandle = buildIsoDoorCrateSprite({
        delivery,
        gx: recSlot.gx,
        gy: recSlot.gy,
        elevation: recSlot.elevation,
        layer: recSlot.layer,
        atlas: this.pixelAtlas,
        styles: this.spriteStyles,
      });
      // Hide pulsing wrench badge once engineer is already on their way to pick it up
      if (delivery.status === 'INSTALLING' && crateHandle.alertBadge) {
        crateHandle.alertBadge.visible = false;
      }
      // Keep newly arrived crate hidden until the courier physically sets it down
      if (this.pendingCourierDropIds.has(delivery.id)) {
        crateHandle.container.visible = false;
      }
      this.doorCrateById.set(delivery.id, crateHandle);
      this.doorCrateTileById.set(delivery.id, {
        gx: recSlot.gx,
        gy: recSlot.gy,
      });
      registerMachine(crateHandle);
    }

    // Commit known entities for pop detection
    this.knownEntityKeys.clear();
    for (const k of currentEntityKeys) {
      this.knownEntityKeys.add(k);
    }
    this.hasInitializedKnownEntities = true;

    // 6. Empty Rack Slots + External Floor Power Zone (Locked/Reserved vs Unlocked)
    const hintGraphics = new Graphics();
    const powerZoneUnlocked = state.room.powerZoneUnlocked;

    for (const slot of layout.rackSlots.slice(0, maxCabinets)) {
      if (occupiedSlotKeys.has(tileKey(slot.gx, slot.gy))) continue;
      const p = isoToScreen(slot.gx, slot.gy);
      drawIsoDiamond(
        hintGraphics,
        p.x,
        p.y,
        HALF_TILE_W - 11,
        HALF_TILE_H - 5.5,
      ).fill({ color: 0xf8fafc, alpha: 0.2 });
      drawDashedIsoDiamond({
        g: hintGraphics,
        cx: p.x,
        cy: p.y,
        halfW: HALF_TILE_W - 11,
        halfH: HALF_TILE_H - 5.5,
        color: 0x64748b,
        width: 1.4,
        alpha: 0.52,
        dashesPerEdge: 4,
      });

      const slotTag = new Text({
        text: slot.label,
        style: this.spriteStyles.smallMono,
      });
      slotTag.anchor.set(0.5, 0.5);
      slotTag.alpha = 0.52;
      slotTag.position.set(p.x, p.y);
      this.slotHintLayer.addChild(slotTag);
    }

    // Dedicated External Floor Power Zone (scales with roomExpansionLevel)
    for (let i = 0; i < maxFloorUps; i++) {
      const slot = layout.powerSlots[i];
      if (!slot || occupiedSlotKeys.has(tileKey(slot.gx, slot.gy))) continue;
      const p = isoToScreen(slot.gx, slot.gy);

      if (!powerZoneUnlocked) {
        drawIsoDiamond(
          hintGraphics,
          p.x,
          p.y,
          HALF_TILE_W - 9,
          HALF_TILE_H - 4.5,
        ).fill({ color: 0x1e293b, alpha: 0.32 });
        drawDashedIsoDiamond({
          g: hintGraphics,
          cx: p.x,
          cy: p.y,
          halfW: HALF_TILE_W - 9,
          halfH: HALF_TILE_H - 4.5,
          color: PALETTE.power,
          width: 1.8,
          alpha: 0.72,
          dashesPerEdge: 4,
        });

        hintGraphics
          .moveTo(p.x - 16, p.y - 3)
          .lineTo(p.x + 16, p.y - 3)
          .moveTo(p.x - 16, p.y + 3)
          .lineTo(p.x + 16, p.y + 3)
          .stroke({ color: PALETTE.power, width: 1.1, alpha: 0.35 });

        if (i === 0) {
          hintGraphics
            .arc(p.x, p.y - 7, 4.2, Math.PI, 0)
            .stroke({ color: PALETTE.powerBright, width: 2 });
          hintGraphics
            .roundRect(p.x - 5.5, p.y - 7, 11, 8.5, 2)
            .fill({ color: PALETTE.power })
            .stroke({ color: PALETTE.outline, width: 1.4 });
          const lockPill = createPillBadge({
            text: 'ZONA ENERGÍA',
            style: this.spriteStyles.pillMono,
            borderColor: PALETTE.power,
            padX: 5,
            padY: 1.5,
          });
          lockPill.alpha = 0.88;
          lockPill.position.set(p.x, p.y + 11);
          this.slotHintLayer.addChild(lockPill);
        }
      } else {
        drawIsoDiamond(
          hintGraphics,
          p.x,
          p.y,
          HALF_TILE_W - 9,
          HALF_TILE_H - 4.5,
        ).fill({ color: PALETTE.power, alpha: 0.16 });
        drawDashedIsoDiamond({
          g: hintGraphics,
          cx: p.x,
          cy: p.y,
          halfW: HALF_TILE_W - 9,
          halfH: HALF_TILE_H - 4.5,
          color: PALETTE.powerBright,
          width: 1.8,
          alpha: 0.85,
          dashesPerEdge: 4,
        });

        const unlockedPill = createPillBadge({
          text: `${slot.label} · 0U`,
          style: this.spriteStyles.pillMono,
          borderColor: PALETTE.powerBright,
          padX: 5,
          padY: 1.5,
        });
        unlockedPill.alpha = 0.9;
        unlockedPill.position.set(p.x, p.y);
        this.slotHintLayer.addChild(unlockedPill);
      }
    }
    this.slotHintLayer.addChildAt(hintGraphics, 0);
    this.updateMachineBadgeVisibility();

    // 7. Build patrol waypoints: DevOps Desk + adjacent walkable aisle tile of every installed machine!
    const patrolList: GridPoint[] = [layout.deskStandTile];
    const seenPatrol = new Set<string>([
      tileKey(layout.deskStandTile.gx, layout.deskStandTile.gy),
    ]);
    for (const handle of this.machineHandles) {
      if (
        handle.kind === 'crate' ||
        handle.kind === 'doorCrate' ||
        handle.kind === 'reservedSlot'
      ) {
        continue;
      }
      const adj = findAdjacentWalkableTile(
        handle.gx,
        handle.gy,
        this.blockedTiles,
        layout,
      );
      const key = tileKey(adj.gx, adj.gy);
      if (!seenPatrol.has(key)) {
        seenPatrol.add(key);
        patrolList.push(adj);
      }
    }
    this.patrolTiles = patrolList;
    // Network wiring is carried cleanly by the overhead metallic ladder trays
    // originating from the Edge Firewalls on the Back-Left demarcation wall (no neon floor/wall cables).
  }

  private resolveEngineTaskDestination(): {
    readonly standTile: GridPoint | null;
    readonly faceTile: GridPoint | null;
    readonly tool: EngineerTool | null;
  } {
    const state = this.state;
    const task = state?.engineer.activeTask;
    if (!state || !task) {
      return { standTile: null, faceTile: null, tool: null };
    }

    const layout = this.getLayout();

    if (task.kind === 'micro_break') {
      return {
        standTile: layout.deskStandTile,
        faceTile: layout.deskTile,
        tool: 'coffee',
      };
    }

    if (task.kind === 'enable_rate_limit') {
      const fwTile = layout.networkSlots[0];
      return {
        standTile: findAdjacentWalkableTile(
          fwTile.gx,
          fwTile.gy,
          this.blockedTiles,
          layout,
        ),
        faceTile: { gx: fwTile.gx, gy: fwTile.gy },
        tool: 'laptop',
      };
    }

    const targetInc =
      task.targetIncidentId !== null
        ? state.activeIncidents.find((inc) => inc.id === task.targetIncidentId)
        : null;

    const handle =
      task.targetHardwareId !== null
        ? (this.machineById.get(task.targetHardwareId) ?? null)
        : null;

    if (handle) {
      const isSoftwareTask =
        task.kind === 'clean_logs' ||
        task.kind === 'reboot_server' ||
        targetInc?.incidentId === 'inc_disk_full_logs' ||
        targetInc?.incidentId === 'inc_memory_leak_hang';
      const tool: EngineerTool = isSoftwareTask ? 'laptop' : 'wrench';
      return {
        standTile: findAdjacentWalkableTile(
          handle.gx,
          handle.gy,
          this.blockedTiles,
          layout,
        ),
        faceTile: { gx: handle.gx, gy: handle.gy },
        tool,
      };
    }

    // Room/global incidents (e.g. overheating or traffic spike)
    if (targetInc?.incidentId === 'inc_overheating') {
      const acSlot = layout.coolingSlots[0];
      return {
        standTile: findAdjacentWalkableTile(
          acSlot.gx,
          acSlot.gy,
          this.blockedTiles,
          layout,
        ),
        faceTile: { gx: acSlot.gx, gy: acSlot.gy },
        tool: 'wrench',
      };
    }

    const fwSlot = layout.networkSlots[0];
    return {
      standTile: findAdjacentWalkableTile(
        fwSlot.gx,
        fwSlot.gy,
        this.blockedTiles,
        layout,
      ),
      faceTile: { gx: fwSlot.gx, gy: fwSlot.gy },
      tool: 'laptop',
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
    this.visualClock += dt;
    this.acEmitClock += animDt;
    this.smokeEmitClock += animDt;
    this.overloadEmitClock += animDt;
    this.ocHeatEmitClock += animDt;
    this.deskSteamEmitClock += animDt;

    // 0. Smooth camera focus / restore tween (easeInOutCubic) + damped camera shake (zero allocations)
    let needsCameraTransform = false;
    if (this.camTweenActive) {
      this.camTweenElapsed += dt;
      const rawT = Math.min(1, this.camTweenElapsed / this.camTweenDuration);
      const ease = easeInOutCubic(rawT);
      this.camZoom =
        this.camFromZoom + (this.camToZoom - this.camFromZoom) * ease;
      this.camX = this.camFromX + (this.camToX - this.camFromX) * ease;
      this.camY = this.camFromY + (this.camToY - this.camFromY) * ease;
      needsCameraTransform = true;
      if (rawT >= 1) {
        this.camTweenActive = false;
        this.camX = Math.round(this.camX);
        this.camY = Math.round(this.camY);
      }
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.01) {
      this.shakeElapsed += dt;
      if (this.shakeElapsed >= this.shakeDuration) {
        this.shakeIntensity = 0;
        this.shakeElapsed = 0;
        this.camX = Math.round(this.camX);
        this.camY = Math.round(this.camY);
        needsCameraTransform = true;
      } else {
        const decay = Math.exp(-this.shakeElapsed * 8.5);
        const amp = this.shakeIntensity * decay;
        shakeX = Math.sin(this.visualClock * 62) * amp;
        shakeY = Math.cos(this.visualClock * 47) * amp * 0.72;
        needsCameraTransform = true;
      }
    }

    if (needsCameraTransform) {
      this.applyCameraTransform(shakeX, shakeY);
    }

    const speedFactor = isPaused ? 0.15 : 0.75 + this.state.speed * 0.3;
    const hasTrafficSpike = this.state.activeIncidents.some(
      (inc) => inc.incidentId === 'inc_traffic_spike',
    );
    const rateLimitActive = this.state.traffic.rateLimitRemainingTicks > 0;
    const emergencyVentActive = this.state.room.emergencyVentRemainingTicks > 0;
    const isBreakerTripped = this.state.room.isBreakerTripped;
    const isElectricalOverload =
      !isBreakerTripped &&
      this.state.room.totalPowerWatts >
        this.state.room.contractedGridWatts + 1e-6;

    // 1. Update pop / squash-and-stretch timers for newly spawned equipment
    for (const [key, elapsed] of this.spawnPopTimers.entries()) {
      const next = elapsed + dt;
      if (next >= POP_DURATION_SEC) {
        this.spawnPopTimers.delete(key);
      } else {
        this.spawnPopTimers.set(key, next);
      }
    }

    // 2. Animate every isometric machine uniquely
    for (let idx = 0; idx < this.machineHandles.length; idx++) {
      const m = this.machineHandles[idx];

      // Pop / squash & stretch spring animation on newly purchased machines
      const popElapsed = this.spawnPopTimers.get(m.entityKey);
      if (popElapsed !== undefined) {
        const u = Math.min(1, popElapsed / POP_DURATION_SEC);
        const damp = Math.exp(-u * 5.2) * Math.sin(u * Math.PI * 2.5);
        const sx = 1 + damp * 0.36;
        const sy = 1 - damp * 0.36;
        const hop = u < 0.45 ? Math.sin((u / 0.45) * Math.PI) * -14 : 0;
        m.visualRoot.scale.set(sx, sy);
        m.visualRoot.position.y = hop;
      } else {
        m.visualRoot.scale.set(1, 1);
        m.visualRoot.position.y = 0;
      }

      // Luminous selection halo gentle pulse at slot base
      if (m.selectionHalo) {
        m.selectionHalo.alpha = 0.78 + Math.sin(this.animClock * 5) * 0.22;
      }

      // Rotating tower intake fan
      if (m.fanRotor) {
        if (m.isOperational) {
          m.fanRotor.rotation = this.animClock * (5.5 + m.loadRatio * 10);
        } else if (m.incidentKind === 'hung') {
          m.fanRotor.rotation = Math.sin(this.animClock * 18) * 0.08;
        }
      }

      // Rotating dual fans on CRAC Industrial & Chiller units (faster in Turbo Mode)
      if (m.fanRotors && m.isOperational) {
        const spinRate = m.turboMode ? 18.0 : 9.5;
        for (let rIdx = 0; rIdx < m.fanRotors.length; rIdx++) {
          m.fanRotors[rIdx].rotation = this.animClock * spinRate + rIdx * 0.9;
        }
      }

      // Pixel-art animated fan rotor frames (zero allocations, texture swap only)
      if (m.animatedSprites && !this.prefersReducedMotion) {
        for (let a = 0; a < m.animatedSprites.length; a++) {
          const anim = m.animatedSprites[a];
          if (anim.activeOnly && !m.isOperational) continue;
          const frameIdx =
            Math.floor(this.animClock * anim.fps + anim.phaseOffset) %
            anim.frames.length;
          const nextTex = anim.frames[frameIdx];
          if (anim.sprite.texture !== nextTex) {
            anim.sprite.texture = nextTex;
          }
        }
      }

      // Wall A/C oscillating louver & cool-cyan airflow particles blowing across central rows
      if (m.louver) {
        if (m.isOperational) {
          const boostedAirflow = emergencyVentActive || Boolean(m.turboMode);
          const swing = Math.sin(
            this.animClock * (boostedAirflow ? 7.2 : 3.0),
          );
          m.louver.position.y = swing * (m.turboMode ? 2.8 : 2.2);
          if (this.acEmitClock >= (boostedAirflow ? 0.14 : 0.28)) {
            this.spawnFxParticle({
              x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 18,
              y: m.fxOrigin.y + (this.nextPseudoRand() - 0.5) * 8,
              vx: (m.turboMode ? -42 : -30) - this.nextPseudoRand() * 18,
              vy: (m.turboMode ? 24 : 18) + this.nextPseudoRand() * 12,
              maxLife: m.turboMode ? 0.85 : 0.72,
              startScale: 1.0,
              endScale: 0.7,
              shape: 'cool',
            });
          }
        } else {
          m.louver.position.y = 0;
        }
      }

      // Firewall sweeping scanner laser & energy shield pulse
      if (m.scanBar && m.scanBaseX !== undefined) {
        const sweep =
          (Math.sin(this.animClock * (hasTrafficSpike ? 7.5 : 3.2)) + 1) / 2;
        m.scanBar.x = m.scanBaseX + sweep * 12;
      }
      if (m.shieldArc) {
        const baseAlpha = rateLimitActive
          ? 0.85
          : hasTrafficSpike
            ? 0.65
            : 0.34;
        m.shieldArc.alpha =
          baseAlpha +
          Math.sin(this.animClock * (rateLimitActive ? 10 : 4)) * 0.18;
      }

      // CPU load / UPS charge pulse
      if (m.pulseBar && m.isOperational) {
        m.pulseBar.alpha =
          0.76 + Math.sin(this.animClock * 4.5 + idx) * 0.24;
      }

      // Staggered blinking LEDs scaled by load
      if (m.blinkLeds && m.isOperational) {
        const rate = 5 + m.loadRatio * 10;
        for (let l = 0; l < m.blinkLeds.length; l++) {
          const wave = Math.sin(this.animClock * rate + l * 1.6 + idx);
          m.blinkLeds[l].alpha = wave > -0.25 ? 1 : 0.3;
        }
      }

      // Overclocked server LEDs (per-server: bright amber glow in Tier 1, pulsing red/magenta in Tier 2)
      if (m.ocPulseLeds && m.isOperational && !isBreakerTripped) {
        for (let l = 0; l < m.ocPulseLeds.length; l++) {
          const entry = m.ocPulseLeds[l];
          const isTier2 = entry.tier === 2;
          const ocRate = isTier2 ? 11.0 : 4.5;
          const wave =
            0.5 + 0.5 * Math.sin(this.animClock * ocRate + entry.phaseOffset + idx);
          entry.graphic.alpha = isTier2
            ? 0.22 + 0.78 * wave
            : 0.78 + 0.22 * wave;
        }
      }

      // Subtle pixel warm air wisps rising from Tier 2 (+40%) server ventilation grilles
      if (
        m.ocHeatOrigins &&
        m.isOperational &&
        !isBreakerTripped &&
        this.ocHeatEmitClock >= 0.32
      ) {
        for (let h = 0; h < m.ocHeatOrigins.length; h++) {
          const origin = m.ocHeatOrigins[h];
          this.spawnFxParticle({
            x: origin.x + (this.nextPseudoRand() - 0.5) * 6,
            y: origin.y + (this.nextPseudoRand() - 0.5) * 3,
            vx: (this.nextPseudoRand() - 0.5) * 10,
            vy: -16 - this.nextPseudoRand() * 10,
            maxLife: 0.65,
            startScale: 0.9,
            endScale: 1.15,
            shape: 'heat',
          });
        }
      }

      // Alert pixel speech bubbles gentle bob (respecting prefers-reduced-motion)
      if (m.alertBadge) {
        const bob = this.prefersReducedMotion
          ? 0
          : Math.round(Math.sin(this.animClock * 4.5 + idx) * 2);
        if (m.kind === 'doorCrate') {
          m.alertBadge.position.y = -34 + bob;
        } else {
          const scalePulse = this.prefersReducedMotion
            ? 1
            : 1 + Math.sin(this.animClock * 5 + idx) * 0.05;
          m.alertBadge.scale.set(scalePulse);
        }
      }

      // Dangling unplugged RJ45 cable pendulum
      if (m.danglingCable) {
        m.danglingCable.rotation = Math.sin(this.animClock * 4.2 + idx) * 0.25;
      }

      // Fault / Overheat pixel flames, rising smoke & electric sparks (matching official reference)
      if (
        (m.incidentKind === 'psu_burnout' || m.incidentKind === 'overheat') &&
        this.smokeEmitClock >= 0.24
      ) {
        const roll = this.nextPseudoRand();
        if (roll < 0.48) {
          this.spawnFxParticle({
            x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 10,
            y: m.fxOrigin.y + 4,
            vx: (this.nextPseudoRand() - 0.5) * 6,
            vy: -14 - this.nextPseudoRand() * 8,
            maxLife: 0.65,
            startScale: 1.1,
            endScale: 0.85,
            shape: 'flame',
          });
        } else if (roll < 0.8) {
          this.spawnFxParticle({
            x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 12,
            y: m.fxOrigin.y - 2,
            vx: (this.nextPseudoRand() - 0.5) * 12,
            vy: -24 - this.nextPseudoRand() * 12,
            maxLife: 0.95,
            startScale: 0.9,
            endScale: 1.25,
            shape: 'smoke',
          });
        } else {
          this.spawnFxParticle({
            x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 12,
            y: m.fxOrigin.y + 2,
            vx: (this.nextPseudoRand() - 0.5) * 44,
            vy: -38 - this.nextPseudoRand() * 20,
            maxLife: 0.34,
            startScale: 1.0,
            endScale: 0.6,
            shape: 'spark',
          });
        }
      }
    }

    // Subtle pixel coffee steam rising from the DevOps Desk ceramic mug
    if (this.deskHandle && this.deskSteamEmitClock >= 0.95) {
      this.deskSteamEmitClock = 0;
      const deskTile = this.getLayout().deskTile;
      const deskPt = isoToScreen(deskTile.gx, deskTile.gy);
      this.spawnFxParticle({
        x: deskPt.x + 15,
        y: deskPt.y - 31,
        vx: (this.nextPseudoRand() - 0.5) * 4,
        vy: -14 - this.nextPseudoRand() * 6,
        maxLife: 0.95,
        startScale: 0.85,
        endScale: 1.1,
        shape: 'steam',
      });
    }

    const anyTurboCooling = this.machineHandles.some(
      (m) => m.kind === 'ac' && m.isOperational && Boolean(m.turboMode),
    );
    const acEmitThreshold =
      emergencyVentActive || anyTurboCooling ? 0.14 : 0.28;
    if (this.acEmitClock >= acEmitThreshold) {
      if (
        anyTurboCooling &&
        (this.state?.room.hasColdAisleContainment ||
          this.state?.hasColdAisleContainment)
      ) {
        const aisleGx = 5.2 + this.nextPseudoRand() * 3.0;
        const aisleGy = 4.1 + this.nextPseudoRand() * 1.1;
        const mistPos = isoToScreen(aisleGx, aisleGy, 34 + this.nextPseudoRand() * 26);
        this.spawnFxParticle({
          x: mistPos.x,
          y: mistPos.y,
          vx: -14 - this.nextPseudoRand() * 12,
          vy: 8 + this.nextPseudoRand() * 8,
          maxLife: 0.72,
          startScale: 1.0,
          endScale: 0.6,
          shape: 'cool',
        });
      }
      this.acEmitClock = 0;
    }
    if (this.smokeEmitClock >= 0.24) {
      this.smokeEmitClock = 0;
    }
    if (this.ocHeatEmitClock >= 0.32) {
      this.ocHeatEmitClock = 0;
    }

    // 2b. Electrical overload pixel sparks on wall breaker panel & rack cabinets (zero allocations)
    if (isElectricalOverload && this.overloadEmitClock >= 0.18) {
      this.overloadEmitClock = 0;

      this.spawnFxParticle({
        x: this.electricalPanelPoint.x + (this.nextPseudoRand() - 0.5) * 10,
        y: this.electricalPanelPoint.y + (this.nextPseudoRand() - 0.5) * 9,
        vx: (this.nextPseudoRand() - 0.5) * 40,
        vy: -20 - this.nextPseudoRand() * 22,
        maxLife: 0.28,
        startScale: 1.0,
        endScale: 0.6,
        shape: 'spark',
      });

      let rackCount = 0;
      for (let idx = 0; idx < this.machineHandles.length; idx++) {
        const m = this.machineHandles[idx];
        if (m.kind === 'rackCabinet5u' || m.kind === 'rack1u' || m.kind === 'rack2u' || m.kind === 'tower') {
          rackCount++;
        }
      }
      if (rackCount > 0) {
        const pickIndex = this.overloadSparkCursor % rackCount;
        this.overloadSparkCursor = (this.overloadSparkCursor + 1) % 10000;
        let seen = 0;
        for (let idx = 0; idx < this.machineHandles.length; idx++) {
          const m = this.machineHandles[idx];
          if (m.kind === 'rackCabinet5u' || m.kind === 'rack1u' || m.kind === 'rack2u' || m.kind === 'tower') {
            if (seen === pickIndex) {
              this.spawnFxParticle({
                x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 18,
                y: m.fxOrigin.y - 4 + (this.nextPseudoRand() - 0.5) * 12,
                vx: (this.nextPseudoRand() - 0.5) * 60,
                vy: -34 - this.nextPseudoRand() * 24,
                maxLife: 0.34,
                startScale: 1.0,
                endScale: 0.6,
                shape: 'spark',
              });
              break;
            }
            seen++;
          }
        }
      }
    } else if (!isElectricalOverload) {
      this.overloadEmitClock = 0;
    }

    // 3. Pooled 2x2px Wire Micro-Pulse Packets (strictly integrated along overhead ladder tray wires)
    const { incomingRps, droppedRps } = this.state.traffic;
    const routes = this.overheadTrayRoutes;
    const activePackets =
      isBreakerTripped || routes.length === 0
        ? 0
        : Math.min(
            MAX_TRAFFIC_PARTICLES,
            Math.max(4, Math.round(incomingRps / 5)),
          );
    const dropRatio = incomingRps > 0 ? droppedRps / incomingRps : 0;

    for (let i = 0; i < this.trafficParticles.length; i++) {
      const p = this.trafficParticles[i];
      if (i >= activePackets) {
        p.visual.visible = false;
        continue;
      }

      const route = routes[p.routeIndex % routes.length];
      p.visual.visible = true;
      p.progress =
        (p.progress + dt * p.speed * speedFactor * (hasTrafficSpike ? 1.45 : 1)) %
        1;

      const isError =
        dropRatio > 0.05 &&
        i % Math.max(2, Math.round(1 / Math.max(0.05, dropRatio))) === 0;
      p.visual.tint = isError
        ? PALETTE.danger
        : hasTrafficSpike
          ? PALETTE.gold
          : route.wireColor;

      // Sample exact position along wire polyline (zero allocations)
      let remaining = p.progress * route.totalLength;
      let px = route.points[0].x;
      let py = route.points[0].y;
      for (let s = 0; s < route.segLengths.length; s++) {
        const segLen = route.segLengths[s];
        if (remaining <= segLen || s === route.segLengths.length - 1) {
          const t = segLen > 0 ? Math.max(0, Math.min(1, remaining / segLen)) : 0;
          const a = route.points[s];
          const b = route.points[s + 1];
          px = a.x + (b.x - a.x) * t;
          py = a.y + (b.y - a.y) * t;
          break;
        }
        remaining -= segLen;
      }
      p.visual.position.set(Math.round(px), Math.round(py));
    }

    // 4. Advance Pooled Pixel-Art FX Particles (frame swap only, ZERO allocations)
    for (let i = 0; i < this.fxParticles.length; i++) {
      const p = this.fxParticles[i];
      if (!p.active) continue;
      p.life += animDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.animTime += animDt;
      if (p.frames.length > 1) {
        const frameIdx = Math.floor(p.animTime * p.fps) % p.frames.length;
        const nextTex = p.frames[frameIdx];
        if (p.sprite.texture !== nextTex) {
          p.sprite.texture = nextTex;
        }
      }
      const t = p.life / p.maxLife;
      p.x += p.vx * animDt;
      p.y += p.vy * animDt;
      p.sprite.position.set(Math.round(p.x), Math.round(p.y));
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      p.sprite.scale.set(sc);
      p.sprite.alpha = (1 - t * 0.72) * 0.96;
    }

    // 4b. Advance Pooled Pixel Binary Code Glyphs ('0' / '1')
    const codeDt = this.debugMode ? Math.max(animDt, dt) : animDt;
    for (let i = 0; i < this.codeParticles.length; i++) {
      const cp = this.codeParticles[i];
      if (!cp.active) continue;
      cp.life += codeDt;
      if (cp.life >= cp.maxLife) {
        cp.active = false;
        cp.sprite.visible = false;
        continue;
      }
      const t = cp.life / cp.maxLife;
      cp.x += cp.vx * codeDt;
      cp.y += cp.vy * codeDt;
      cp.sprite.position.set(Math.round(cp.x), Math.round(cp.y));
      cp.sprite.alpha = (1 - t) * 0.96;
    }

    // 5. Advance Floating Green Checkmarks (✓)
    for (let i = 0; i < this.checkmarks.length; i++) {
      const c = this.checkmarks[i];
      if (!c.active) continue;
      c.life += dt;
      if (c.life >= c.maxLife) {
        c.active = false;
        c.container.visible = false;
        continue;
      }
      const u = c.life / c.maxLife;
      const popScale = u < 0.2 ? 0.4 + (u / 0.2) * 0.7 : 1.1 - ((u - 0.2) / 0.8) * 0.1;
      c.container.scale.set(popScale);
      c.container.position.set(Math.round(c.baseX), Math.round(c.baseY - u * 22));
      c.container.alpha = u > 0.65 ? Math.max(0, 1 - (u - 0.65) / 0.35) : 1;
    }

    // 5b. Advance Pooled Diegetic Pixel Speech Bubbles (zero allocations!)
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const f = this.floatingTexts[i];
      if (!f.active) continue;
      f.life += dt;
      if (f.life >= f.maxLife) {
        f.active = false;
        f.container.visible = false;
        continue;
      }
      const u = f.life / f.maxLife;
      const popScale =
        u < 0.12
          ? 0.6 + (u / 0.12) * 0.48
          : u < 0.24
            ? 1.08 - ((u - 0.12) / 0.12) * 0.08
            : 1.0;
      const easeOutLift = 1 - (1 - u) * (1 - u);
      f.container.scale.set(popScale);
      f.container.position.set(Math.round(f.baseX), Math.round(f.baseY - easeOutLift * 22));
      f.container.alpha = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1;
    }

    // 6. Smooth pixel heat shimmer strips when room >= 36°C (zero jitter, zero allocations)
    const isHot = this.state.room.temperatureC >= 36;
    if (isHot) {
      this.thermalOverlay.alpha = this.prefersReducedMotion
        ? 0.75
        : 0.72 + Math.sin(this.animClock * 4.5) * 0.28;
      for (let i = 0; i < this.heatWaves.length; i++) {
        const wave = this.heatWaves[i];
        const base = this.heatWaveBasePoints[i];
        wave.visible = true;
        if (this.fxHeatWaveFrames.length > 1 && !this.prefersReducedMotion) {
          const frameIdx = Math.floor(this.animClock * 6 + i) % this.fxHeatWaveFrames.length;
          wave.texture = this.fxHeatWaveFrames[frameIdx];
        }
        const rise = (this.animClock * 20 + i * 16) % 44;
        wave.position.set(Math.round(base.x), Math.round(base.y - rise));
        wave.alpha = Math.sin((rise / 44) * Math.PI) * 0.72;
      }
    } else {
      this.thermalOverlay.alpha = 1;
      for (let i = 0; i < this.heatWaves.length; i++) {
        this.heatWaves[i].visible = false;
      }
    }

    // 6a. Animate pooled pixel tactical overlay flow dots (cooling vectors / live electrical buses)
    if (this.viewLens !== 'normal') {
      const flowDt = isPaused ? dt * 0.25 : dt;
      for (let i = 0; i < this.tacticalFlowDots.length; i++) {
        const dot = this.tacticalFlowDots[i];
        if (!dot.active) continue;
        dot.progress = (dot.progress + flowDt * dot.speed) % 1;
        dot.sprite.position.set(
          Math.round(dot.fromX + (dot.toX - dot.fromX) * dot.progress),
          Math.round(dot.fromY + (dot.toY - dot.fromY) * dot.progress),
        );
        dot.sprite.alpha = 0.45 + Math.sin(dot.progress * Math.PI) * 0.55;
      }
    }

    // 6b. Electrical Cabinet Live Status LED, Hover/Tap Glow, Overload Flashes & Blackout Strobe (zero allocations)
    if (this.electricalPanelTapFlash > 0) {
      this.electricalPanelTapFlash = Math.max(
        0,
        this.electricalPanelTapFlash - dt * 3.4,
      );
    }

    if (isBreakerTripped) {
      const blinkOn = this.prefersReducedMotion
        ? true
        : Math.sin(this.visualClock * 10.5) > -0.15;
      this.electricalPanelLed.tint = blinkOn ? PALETTE.ledRed : 0x450a0a;
      this.electricalPanelLed.alpha = this.prefersReducedMotion
        ? 0.9
        : blinkOn
          ? 1
          : 0.45;
    } else if (isElectricalOverload) {
      const amberPulse = this.prefersReducedMotion
        ? 0.85
        : 0.68 + 0.32 * (0.5 + 0.5 * Math.sin(this.visualClock * 8));
      this.electricalPanelLed.tint = PALETTE.ledAmber;
      this.electricalPanelLed.alpha = amberPulse;
    } else {
      this.electricalPanelLed.tint = PALETTE.ledGreen;
      this.electricalPanelLed.alpha = 1;
    }

    const alertGlowAlpha = isBreakerTripped
      ? this.prefersReducedMotion
        ? 0.55
        : 0.34 + 0.42 * (0.5 + 0.5 * Math.sin(this.visualClock * 6.8))
      : isElectricalOverload
        ? this.prefersReducedMotion
          ? 0.4
          : 0.24 + 0.28 * (0.5 + 0.5 * Math.sin(this.visualClock * 7.5))
        : 0;
    const hoverGlowAlpha = this.isHoveringElectricalPanel ? 0.72 : 0;
    const tapGlowAlpha = this.electricalPanelTapFlash * 0.92;
    const targetGlowAlpha = Math.max(alertGlowAlpha, hoverGlowAlpha, tapGlowAlpha);
    this.electricalPanelHoverGlow.alpha +=
      (targetGlowAlpha - this.electricalPanelHoverGlow.alpha) *
      Math.min(1, dt * 14);

    if (isElectricalOverload) {
      this.overloadFlickerOverlay.visible = true;
      if (this.prefersReducedMotion) {
        // Calm static tint under prefers-reduced-motion (zero strobe/flicker)
        this.overloadFlickerOverlay.alpha = 0.22;
        this.electricalPanelFlash.visible = false;
        for (let i = 0; i < this.rackOverloadFlashes.length; i++) {
          this.rackOverloadFlashes[i].visible = false;
        }
      } else {
        const dipWave =
          Math.sin(this.visualClock * 21) * Math.sin(this.visualClock * 9.7);
        this.overloadFlickerOverlay.alpha = 0.35 + Math.max(0, dipWave) * 0.65;

        const panelFlicker =
          Math.sin(this.visualClock * 26) * Math.sin(this.visualClock * 11.3);
        const showPanelFlash = panelFlicker > 0.12;
        this.electricalPanelFlash.visible = showPanelFlash;
        if (showPanelFlash) {
          this.electricalPanelFlash.position.set(
            this.electricalPanelPoint.x + Math.sin(this.visualClock * 31) * 2.5,
            this.electricalPanelPoint.y + Math.cos(this.visualClock * 23) * 2.5,
          );
          const sc = 0.68 + Math.abs(panelFlicker) * 0.52;
          this.electricalPanelFlash.scale.set(sc);
          this.electricalPanelFlash.rotation = this.visualClock * 9;
          this.electricalPanelFlash.alpha = 0.55 + Math.abs(panelFlicker) * 0.45;
        }

        let flashIdx = 0;
        for (
          let idx = 0;
          idx < this.machineHandles.length &&
          flashIdx < this.rackOverloadFlashes.length;
          idx++
        ) {
          const m = this.machineHandles[idx];
          if (
            m.kind !== 'rackCabinet5u' &&
            m.kind !== 'rack1u' &&
            m.kind !== 'rack2u' &&
            m.kind !== 'tower'
          ) {
            continue;
          }
          const flash = this.rackOverloadFlashes[flashIdx];
          const phase = this.visualClock * (21 + flashIdx * 3.7) + flashIdx * 1.9;
          const rackFlicker = Math.sin(phase) * Math.sin(phase * 0.43);
          const showRackFlash = rackFlicker > 0.24;
          flash.visible = showRackFlash;
          if (showRackFlash) {
            flash.position.set(
              m.fxOrigin.x + Math.sin(phase * 1.3) * 7,
              m.fxOrigin.y - 8 + Math.cos(phase * 1.1) * 5,
            );
            const sc = 0.68 + Math.abs(rackFlicker) * 0.6;
            flash.scale.set(sc);
            flash.rotation = -phase * 0.4;
            flash.alpha = 0.5 + Math.abs(rackFlicker) * 0.5;
          }
          flashIdx++;
        }
        for (let i = flashIdx; i < this.rackOverloadFlashes.length; i++) {
          this.rackOverloadFlashes[i].visible = false;
        }
      }
    } else {
      this.overloadFlickerOverlay.visible = false;
      this.electricalPanelFlash.visible = false;
      for (let i = 0; i < this.rackOverloadFlashes.length; i++) {
        this.rackOverloadFlashes[i].visible = false;
      }
    }

    if (isBreakerTripped) {
      this.blackoutOverlay.visible = true;
      this.emergencyLightOverlay.visible = true;
      this.emergencyBeaconGlow.visible = true;
      this.emergencyBeaconGlow.position.set(
        this.emergencyBeaconPoint.x,
        this.emergencyBeaconPoint.y,
      );
      if (this.prefersReducedMotion) {
        // Steady dim emergency wash under prefers-reduced-motion (zero strobe)
        this.emergencyLightOverlay.alpha = 0.32;
        this.emergencyBeaconGlow.alpha = 0.55;
        this.emergencyBeaconGlow.scale.set(1.0);
      } else {
        const strobeWave = 0.5 + 0.5 * Math.sin(this.visualClock * 6.8);
        const sharpPulse = strobeWave * strobeWave;
        this.emergencyLightOverlay.alpha = 0.22 + sharpPulse * 0.78;
        this.emergencyBeaconGlow.alpha = 0.32 + sharpPulse * 0.68;
        this.emergencyBeaconGlow.scale.set(0.86 + sharpPulse * 0.36);
      }

      // Project amber SAI backup beacons above the blackout wash so surviving UPS units shine clearly
      const upsPulse = this.prefersReducedMotion
        ? 0.86
        : 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(this.visualClock * 4.2));
      for (let i = 0; i < this.blackoutUpsBeacons.length; i++) {
        const beacon = this.blackoutUpsBeacons[i];
        const pt = this.upsWorldPoints[i];
        if (pt && this.state.room.upsBatteryPercent > 0.1) {
          beacon.visible = true;
          beacon.position.set(
            this.worldContainer.position.x + pt.x * this.camZoom,
            this.worldContainer.position.y + pt.y * this.camZoom,
          );
          beacon.scale.set((0.88 + upsPulse * 0.24) * Math.max(0.75, this.camZoom));
          beacon.alpha = upsPulse;
        } else {
          beacon.visible = false;
        }
      }
    } else {
      this.blackoutOverlay.visible = false;
      this.emergencyLightOverlay.visible = false;
      this.emergencyBeaconGlow.visible = false;
      for (let i = 0; i < this.blackoutUpsBeacons.length; i++) {
        this.blackoutUpsBeacons[i].visible = false;
      }
    }

    // 7. Animate Delivery Courier & Sliding CPD Blast Door
    const courierRes = this.courierSprite.update(
      isPaused ? 0 : dt,
      this.state.speed || 1,
    );
    const isDoorOpenNow = courierRes.doorOpenProgress > 0.05;
    if (isDoorOpenNow && !this.prevDoorWasOpen) {
      this.onSceneSound('door_slide');
    }
    this.prevDoorWasOpen = isDoorOpenNow;
    this.updateDoorAnimation(courierRes.doorOpenProgress);
    if (courierRes.droppedDeliveryId !== null) {
      this.pendingCourierDropIds.delete(courierRes.droppedDeliveryId);
      const crateHandle = this.doorCrateById.get(courierRes.droppedDeliveryId);
      if (crateHandle) {
        crateHandle.container.visible = true;
        this.spawnPopTimers.set(crateHandle.entityKey, 0);
      }
      this.emitEngineerFx('dust', courierRes.dropWorldX, courierRes.dropWorldY);
    }

    // 8. Update Chunky Isometric DevOps Engineer (delivery carry/install / debug at desk / patrol / repair / depth-sorted)
    if (this.deskHandle?.monitorGlow) {
      if (this.debugMode) {
        this.deskHandle.monitorGlow.visible = true;
        const glowPulse = 0.5 + 0.5 * Math.sin(this.visualClock * 7.2);
        this.deskHandle.monitorGlow.alpha = 0.58 + glowPulse * 0.36;
        this.deskHandle.monitorGlow.scale.set(0.98 + glowPulse * 0.04);
      } else {
        this.deskHandle.monitorGlow.visible = false;
      }
    }
    if (this.deskHandle?.coffeeSteam) {
      const steamWave = Math.sin(this.visualClock * 2.4);
      this.deskHandle.coffeeSteam.alpha = 0.44 + 0.32 * (0.5 + 0.5 * steamWave);
      this.deskHandle.coffeeSteam.scale.set(
        1 + steamWave * 0.06,
        0.92 + (0.5 + 0.5 * Math.cos(this.visualClock * 2.4)) * 0.16,
      );
      this.deskHandle.coffeeSteam.skew.x = steamWave * 0.1;
    }

    const activeLayout = this.getLayout();
    const activeDelivery = this.resolveActiveDeliveryInstall();
    const taskDest = activeDelivery
      ? { standTile: null, faceTile: null, tool: null }
      : this.resolveEngineTaskDestination();

    this.engineerSprite.update({
      dt,
      engineer: this.state.engineer,
      blockedTiles: this.blockedTiles,
      roomLayout: activeLayout,
      taskStandTile: taskDest.standTile,
      taskFaceTile: taskDest.faceTile,
      taskTool: taskDest.tool,
      deliveryInstall: activeDelivery?.directive ?? null,
      debugAtDesk: this.debugMode,
      patrolTiles: this.patrolTiles,
      isPaused,
      onEmitFx: this.emitEngineerFx,
      onRepairComplete: this.triggerRepairCheckmark,
      onDeliveryStageChange: this.handleDeliveryStageChange,
    });

    // 8b. Update hired DevOps Crew sprites (pre-allocated pool, 0 per-frame allocations)
    const crewMembers = this.state.crew.members;
    for (let i = 0; i < this.crewSprites.length; i++) {
      const slot = this.crewSprites[i];
      let hiredMember = null;
      for (let j = 0; j < crewMembers.length; j++) {
        if (crewMembers[j].roleId === slot.roleId) {
          hiredMember = crewMembers[j];
          break;
        }
      }
      if (!hiredMember) {
        slot.sprite.container.visible = false;
        continue;
      }
      slot.sprite.container.visible = true;
      const targetMeta =
        hiredMember.targetHardwareId !== null
          ? this.machineById.get(hiredMember.targetHardwareId) ?? null
          : null;
      const standTile = targetMeta
        ? findAdjacentWalkableTile(
            targetMeta.gx,
            targetMeta.gy,
            this.blockedTiles,
            activeLayout,
          )
        : null;
      const faceTile = targetMeta
        ? { gx: targetMeta.gx, gy: targetMeta.gy }
        : null;
      const tool: EngineerTool | null =
        hiredMember.activeTaskKind !== null
          ? hiredMember.roleId === 'sre_oncall'
            ? 'laptop'
            : 'wrench'
          : null;
      slot.sprite.update({
        dt,
        engineer: CREW_SYNTHETIC_ENGINEER,
        blockedTiles: this.blockedTiles,
        roomLayout: activeLayout,
        taskStandTile: standTile,
        taskFaceTile: faceTile,
        taskTool: tool,
        deliveryInstall: null,
        debugAtDesk: false,
        patrolTiles: getCrewPatrolLoop(activeLayout, i),
        isPaused:
          isPaused ||
          hiredMember.shiftMode === 'rest' ||
          hiredMember.onBreakTicks > 0,
        onEmitFx: this.emitEngineerFx,
        onRepairComplete: CREW_NOOP_REPAIR_COMPLETE,
      });
    }

    // 9. Update staged installation crate & chunky progress bar above destination while mounting
    const engDelivery = this.engineerSprite.getDeliveryInstallStatus();
    if (
      activeDelivery !== null &&
      engDelivery.deliveryId === activeDelivery.delivery.id &&
      engDelivery.stage === 'installing'
    ) {
      const dest = activeDelivery.destMeta;
      const crateGx = dest.gx;
      const crateGy = dest.isRack ? dest.gy + 0.45 : dest.gy;
      const cratePos = isoToScreen(crateGx, crateGy, dest.isWallAc ? 48 : 0);
      this.stagedInstallCrate.position.set(cratePos.x, cratePos.y);
      this.stagedInstallCrate.zIndex = crateGx + crateGy + 0.1;
      this.stagedInstallCrate.visible = true;

      const totalTicks = Math.max(1, activeDelivery.delivery.totalInstallTicks);
      const completedTicks = Math.max(
        0,
        totalTicks - activeDelivery.delivery.remainingInstallTicks,
      );
      const targetProgress = Math.max(0.08, Math.min(1, completedTicks / totalTicks));
      if (this.activeProgressDeliveryId !== activeDelivery.delivery.id) {
        this.activeProgressDeliveryId = activeDelivery.delivery.id;
        this.smoothedInstallProgress = targetProgress;
      } else {
        const tickFillRate = isPaused ? 0 : (this.state.speed || 1) / totalTicks;
        const maxIntraTick = Math.min(0.98, (completedTicks + 0.92) / totalTicks);
        this.smoothedInstallProgress = Math.min(
          maxIntraTick,
          Math.max(
            targetProgress,
            this.smoothedInstallProgress + dt * tickFillRate * 0.85,
          ),
        );
      }

      const barElevation = dest.isRack ? 124 : dest.isWallAc ? 94 : 68;
      const barPos = isoToScreen(dest.gx, dest.gy, barElevation);
      this.installProgressContainer.position.set(barPos.x, barPos.y);
      this.installProgressFill.scale.set(
        Math.max(0.06, Math.min(1, this.smoothedInstallProgress)),
        1,
      );
      const pctInt = Math.round(this.smoothedInstallProgress * 100);
      this.installProgressLabel.text = `🔧 ${pctInt}%`;
      this.installProgressContainer.visible = true;
    } else {
      this.stagedInstallCrate.visible = false;
      this.installProgressContainer.visible = false;
      if (activeDelivery === null) {
        this.activeProgressDeliveryId = null;
        this.smoothedInstallProgress = 0;
      }
    }
  };

  private readonly handleDeliveryStageChange = (
    deliveryId: string,
    stage: 'picked_up' | 'placed_at_dest',
  ): void => {
    if (stage === 'picked_up') {
      this.pickedUpDeliveryIds.add(deliveryId);
      const crateHandle = this.doorCrateById.get(deliveryId);
      if (crateHandle) {
        crateHandle.container.visible = false;
      }
    } else if (stage === 'placed_at_dest') {
      const destMeta = this.deliveryDestTileById.get(deliveryId);
      if (destMeta) {
        const pos = isoToScreen(destMeta.gx, destMeta.gy);
        this.emitEngineerFx('dust', pos.x, pos.y);
      }
    }
  };

  private resolveActiveDeliveryInstall(): {
    readonly delivery: PendingDelivery;
    readonly directive: DeliveryInstallDirective;
    readonly destMeta: {
      readonly gx: number;
      readonly gy: number;
      readonly isRack: boolean;
      readonly isWallAc: boolean;
    };
  } | null {
    const state = this.state;
    const task = state?.engineer.activeTask;
    if (!state || !task || task.kind !== 'install_hardware') {
      return null;
    }
    const deliveryId = task.targetDeliveryId;
    if (!deliveryId) return null;

    const delivery = state.pendingDeliveries.find(
      (d) => d.id === deliveryId && d.status === 'INSTALLING',
    );
    if (!delivery) return null;

    const layout = this.getLayout();
    const destMeta = this.deliveryDestTileById.get(delivery.id) ?? {
      gx: layout.rackSlots[0].gx,
      gy: layout.rackSlots[0].gy,
      isRack: delivery.targetRackId !== null,
      isWallAc: HARDWARE_BY_ID[delivery.hardwareId].category === 'cooling',
    };

    const pickupFaceTile =
      this.doorCrateTileById.get(delivery.id) ?? layout.doorReceptionSlots[0];
    const destStandTile = findAdjacentWalkableTile(
      destMeta.gx,
      destMeta.gy,
      this.blockedTiles,
      layout,
    );

    return {
      delivery,
      destMeta,
      directive: {
        deliveryId: delivery.id,
        pickupStandTile: layout.doorPickupTile,
        pickupFaceTile,
        destStandTile,
        destFaceTile: { gx: destMeta.gx, gy: destMeta.gy },
        speedMultiplier: state.speed || 1,
      },
    };
  }

  /**
   * Returns PixelAtlas VRAM and sprite metrics for QA diagnostics.
   */
  public getAtlasStats(): {
    readonly pages: number;
    readonly vramBytes: number;
    readonly spriteCount: number;
  } {
    return {
      pages: this.pixelAtlas.getPageCount(),
      vramBytes: this.pixelAtlas.getVramBytes(),
      spriteCount: this.pixelAtlas.getSpriteIds().length,
    };
  }

  /**
   * Deterministically stages Phase 3 visual QA showcase presets (dev-only helper).
   */
  public stagePhase3Showcase(
    preset: 'crew' | 'debug' | 'blackout' | 'thermal',
  ): void {
    if (this.destroyed) return;
    const layout = this.getLayout();
    if (preset === 'crew') {
      this.setViewLens('normal');
      this.setDebugMode(false);
      this.engineerSprite.setPoseOverrideForShowcase({
        gx: 6.2,
        gy: 7.4,
        dir: 'ne',
        pose: 'laptop_0',
      });
      const crewPoses: readonly {
        readonly roleId: CrewRoleId;
        readonly gx: number;
        readonly gy: number;
        readonly dir: 'se' | 'sw' | 'ne' | 'nw';
        readonly pose: 'laptop_0' | 'wrench_0' | 'carry_0' | 'coffee_0';
      }[] = [
        { roleId: 'junior_ops', gx: 5.0, gy: 7.0, dir: 'ne', pose: 'carry_0' },
        { roleId: 'sre_oncall', gx: 6.0, gy: 4.1, dir: 'ne', pose: 'laptop_0' },
        { roleId: 'thermal_hw_eng', gx: 7.2, gy: 7.0, dir: 'ne', pose: 'wrench_0' },
        { roleId: 'cloud_architect', gx: 10.6, gy: 12.1, dir: 'sw', pose: 'coffee_0' },
      ];
      for (const spec of crewPoses) {
        const slot = this.crewSprites.find((c) => c.roleId === spec.roleId);
        if (slot) {
          slot.sprite.container.visible = true;
          slot.sprite.setPoseOverrideForShowcase({
            gx: spec.gx,
            gy: spec.gy,
            dir: spec.dir,
            pose: spec.pose,
          });
        }
      }
      this.courierSprite.setShowcasePose(2.6, 6.2, 'se', 'push_loaded_0');

      // Spawn crisp diegetic income bubbles well separated above racks
      const b1 = isoToScreen(5, 3, 108);
      const b2 = isoToScreen(7, 6, 114);
      this.spawnFloatingText(b1.x, b1.y, '+$150', 'success');
      this.spawnFloatingText(b2.x, b2.y, '+$450', 'success');
      // Freeze their pop scale at 1.0 for sharp screenshot readability
      for (const f of this.floatingTexts) {
        if (f.active) {
          f.life = 0.7;
          f.container.scale.set(1);
          f.container.alpha = 1;
        }
      }
      this.focusWorldPoint(6.2, 6.2, 0.72, 26);
    } else if (preset === 'debug') {
      this.setViewLens('normal');
      this.setDebugMode(true);
      this.courierSprite.clearShowcasePose();
      this.engineerSprite.setPoseOverrideForShowcase({
        gx: layout.deskSeatTile.gx,
        gy: layout.deskSeatTile.gy,
        dir: 'ne',
        pose: 'sit_debug_0',
        zIndexOverride: layout.deskTile.gx + layout.deskTile.gy + 0.36,
      });
      const deskPt = isoToScreen(layout.deskTile.gx, layout.deskTile.gy);
      this.spawnCodeParticle(deskPt.x + 8, deskPt.y - 44);
      this.spawnCodeParticle(deskPt.x - 4, deskPt.y - 50);
      this.spawnFxParticle({
        x: deskPt.x + 15,
        y: deskPt.y - 31,
        vx: 0,
        vy: -8,
        maxLife: 2,
        startScale: 1,
        endScale: 1,
        shape: 'steam',
      });
      this.focusWorldPoint(11.15, 11.4, 2.0, 26);
    } else if (preset === 'blackout') {
      this.setViewLens('normal');
      this.setDebugMode(false);
      this.courierSprite.clearShowcasePose();
      this.engineerSprite.setPoseOverrideForShowcase({
        gx: 5.0,
        gy: 7.4,
        dir: 'ne',
        pose: 'wrench_0',
      });
      // Seed visible flames, smoke, sparks on fault racks and OC2 heat wisps
      for (const m of this.machineHandles) {
        if (m.incidentKind === 'psu_burnout' || m.incidentKind === 'overheat') {
          this.spawnFxParticle({
            x: m.fxOrigin.x,
            y: m.fxOrigin.y + 4,
            vx: 0,
            vy: -4,
            maxLife: 2,
            startScale: 1.35,
            endScale: 1.35,
            shape: 'flame',
          });
          this.spawnFxParticle({
            x: m.fxOrigin.x + 3,
            y: m.fxOrigin.y - 10,
            vx: 0,
            vy: -6,
            maxLife: 2,
            startScale: 1.25,
            endScale: 1.25,
            shape: 'smoke',
          });
          this.spawnFxParticle({
            x: m.fxOrigin.x - 8,
            y: m.fxOrigin.y + 2,
            vx: -8,
            vy: -12,
            maxLife: 2,
            startScale: 1.2,
            endScale: 1.2,
            shape: 'spark',
          });
        }
        if (m.ocHeatOrigins) {
          for (const origin of m.ocHeatOrigins) {
            this.spawnFxParticle({
              x: origin.x,
              y: origin.y - 2,
              vx: 0,
              vy: -6,
              maxLife: 2,
              startScale: 1.15,
              endScale: 1.15,
              shape: 'heat',
            });
          }
        }
      }
      this.updateAtmosphereOverlays();
      this.resetCamera();
    } else if (preset === 'thermal') {
      this.setDebugMode(false);
      this.courierSprite.clearShowcasePose();
      this.setViewLens('thermal');
      this.resetCamera();
    }
  }

  /**
   * Deterministically stages CEO visual QA presets for adjacent wings & character anatomy (dev-only helper).
   */
  public stageWingShowcase(
    preset: 'chars' | 'core_plots' | 'expanded_l' | 'multi_aisle',
  ): void {
    if (this.destroyed) return;
    if (preset === 'chars') {
      this.setViewLens('normal');
      this.setDebugMode(false);
      this.courierSprite.clearShowcasePose();
      // Tight centered cluster in open Core floor showing ALL 4 directions (se, sw, ne, nw)
      this.engineerSprite.setPoseOverrideForShowcase({
        gx: 3.1,
        gy: 6.4,
        dir: 'se',
        pose: 'idle',
      });
      const lineup: readonly {
        readonly roleId: CrewRoleId;
        readonly gx: number;
        readonly gy: number;
        readonly dir: 'se' | 'sw' | 'ne' | 'nw';
        readonly pose: 'idle' | 'walk_0' | 'laptop_0' | 'wrench_0';
      }[] = [
        { roleId: 'junior_ops', gx: 4.5, gy: 6.4, dir: 'ne', pose: 'idle' },
        { roleId: 'sre_oncall', gx: 3.6, gy: 7.4, dir: 'sw', pose: 'walk_0' },
        { roleId: 'thermal_hw_eng', gx: 5.2, gy: 7.5, dir: 'nw', pose: 'laptop_0' },
        { roleId: 'cloud_architect', gx: 6.0, gy: 8.5, dir: 'se', pose: 'wrench_0' },
      ];
      for (const spec of lineup) {
        const slot = this.crewSprites.find((c) => c.roleId === spec.roleId);
        if (slot) {
          slot.sprite.container.visible = true;
          slot.sprite.setPoseOverrideForShowcase({
            gx: spec.gx,
            gy: spec.gy,
            dir: spec.dir,
            pose: spec.pose,
          });
        }
      }
      this.focusWorldPoint(4.6, 7.5, 2.25, 16);
      return;
    }

    // Hide crew overrides on wide campus shots
    for (const c of this.crewSprites) {
      c.sprite.container.visible = false;
    }
    this.courierSprite.clearShowcasePose();
    this.resetCamera();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.app.ticker.remove(this.handleTick);
    this.unbindCameraEvents();
    this.materialAtlas.destroy();
    this.pixelAtlas.destroy();
    this.root.destroy({ children: true });
  }
}
