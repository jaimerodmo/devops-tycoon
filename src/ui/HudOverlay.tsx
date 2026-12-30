import { useEffect, useRef, useState } from 'react';
import type { AudioSettings, SoundEffectId } from '../audio/index.ts';
import type { CameraFocusTarget, TacticalViewLens } from '../canvas/PixiCanvas.tsx';
import {
  ACHIEVEMENTS_BY_ID,
  ALL_HARDWARE,
  ALL_TECH_TREE,
  ERA1_RACK_CABINETS,
  ERAS_BY_ID,
  HARDWARE_BY_ID,
  IAC_BLUEPRINT_CONFIG,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  RACK_CABINETS_BY_ID,
  ROOM_TIERS_BY_TIER,
  SIMULATION_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { OnboardingStepId } from '../data/index.ts';
import {
  computeCampusCapacity,
  getEffectiveHardwarePrice,
  getNextPurchasableWings,
} from '../engine/index.ts';
import type {
  GameAction,
  GameState,
  HardwareInstance,
  SimulationSpeed,
} from '../engine/index.ts';
import { ContractsPanel } from './ContractsPanel.tsx';
import { CrewPanel } from './CrewPanel.tsx';
import { DebugTerminalModal } from './DebugTerminalModal.tsx';
import { isServerHostDown } from './debugTerminalHelpers.ts';
import {
  IconAlert,
  IconAutomation,
  IconBolt,
  IconCash,
  IconCharts,
  IconCoffee,
  IconContracts,
  IconCooling,
  IconCrew,
  IconGear,
  IconLogs,
  IconNetwork,
  IconNews,
  IconPackage,
  IconPause,
  IconPlay,
  IconRack,
  IconResearch,
  IconServer,
  IconShield,
  IconShop,
  IconSoundOff,
  IconSoundOn,
  IconSpeed,
  IconThermo,
} from './DevOpsIcons.tsx';
import { DevOpsPixelLogo } from './DevOpsPixelLogo.tsx';
import { EquipmentFrontView } from './EquipmentFrontView.tsx';
import { EraProgressSheet, type EraSheetTab } from './EraProgressSheet.tsx';
import { FinancialCrisisModal } from './FinancialCrisisModal.tsx';
import { OnboardingOverlay } from './OnboardingOverlay.tsx';
import { PostmortemModal } from './PostmortemModal.tsx';
import { PowerPanelSheet } from './PowerPanelSheet.tsx';
import {
  ProfileSheet,
  type AuthUserSummary,
  type CloudSyncStatus,
} from './ProfileSheet.tsx';
import { RackFrontView } from './RackFrontView.tsx';
import { RunbooksPanel } from './RunbooksPanel.tsx';
import { ShiftHandoverModal } from './ShiftHandoverModal.tsx';
import { SprintOkrCard } from './SprintOkrCard.tsx';
import { TechTreePanel } from './TechTreePanel.tsx';
import { TelemetryCharts } from './TelemetryCharts.tsx';
import type { UxPreferences } from './uxPreferences.ts';
import { WorldNewsModal } from './WorldNewsModal.tsx';
import {
  formatMarketMultiplier,
  getNewsHudBadge,
  type MarketDeltaTone,
} from './worldNewsHelpers.ts';
import './hud.css';

export type DrawerTab =
  | 'node'
  | 'shop'
  | 'tech'
  | 'logs'
  | 'ops'
  | 'traffic'
  | 'power'
  | 'era'
  | null;

export type OpsSubTab = 'traffic' | 'contracts' | 'runbooks' | 'crew' | 'charts';

export interface HudOverlayProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly nodeInspectNonce?: number;
  readonly powerPanelNonce?: number;
  readonly authUser: AuthUserSummary | null;
  readonly syncStatus: CloudSyncStatus;
  readonly lastCloudSaveAt: string | null;
  readonly externalNotice?: string | null;
  readonly onDismissExternalNotice?: () => void;
  readonly viewLens?: TacticalViewLens;
  readonly onSetViewLens?: (lens: TacticalViewLens) => void;
  readonly isAutoPaused?: boolean;
  readonly uxPrefs?: UxPreferences;
  readonly onUpdateUxPrefs?: (patch: Partial<UxPreferences>) => void;
  readonly onOverlayBlockingChange?: (blocking: boolean) => void;
  readonly audioSettings?: AudioSettings;
  readonly onUpdateAudioSettings?: (patch: Partial<AudioSettings>) => void;
  readonly onPlaySfx?: (id: SoundEffectId) => void;
  readonly onExportSave?: () => void;
  readonly onTriggerShiftHandover?: () => {
    readonly ok: boolean;
    readonly message: string;
  };
  readonly onSelectHardware: (id: string | null) => void;
  readonly onSelectRack: (rackId: string | null) => void;
  readonly onFocusChange?: (target: CameraFocusTarget | null) => void;
  readonly onDispatch: (action: GameAction) => void;
  readonly onReset: () => void;
  readonly onSignOut: () => Promise<void>;
  readonly onManualSave: () => Promise<void>;
  readonly initialOpenTab?: DrawerTab;
  readonly initialOpsSubTab?: OpsSubTab;
  readonly initialOpenNews?: boolean;
  readonly initialDebugSession?: {
    readonly incidentId: string;
    readonly hardwareId: string;
    readonly hostname: string;
  } | null;
}

function formatCompactWatts(watts: number): string {
  const rounded = Math.round(watts);
  if (rounded >= 10000) {
    return `${(rounded / 1000).toFixed(0)}k`;
  }
  if (rounded >= 1000) {
    const val = (rounded / 1000).toFixed(1);
    return `${val.endsWith('.0') ? val.slice(0, -2) : val}k`;
  }
  return `${rounded}`;
}

const SPEED_OPTIONS: readonly {
  readonly speed: SimulationSpeed;
  readonly label: string;
}[] = [
  { speed: 0, label: '||' },
  { speed: 1, label: '1x' },
  { speed: 2, label: '2x' },
  { speed: 4, label: '4x' },
];

const RUNNING_SPEED_CYCLE: readonly SimulationSpeed[] = [1, 2, 4];

export function HudOverlay({
  gameState,
  selectedHardwareId,
  selectedRackId,
  nodeInspectNonce = 0,
  powerPanelNonce = 0,
  authUser,
  syncStatus,
  lastCloudSaveAt,
  externalNotice = null,
  onDismissExternalNotice,
  viewLens = 'normal',
  onSetViewLens,
  isAutoPaused = false,
  uxPrefs,
  onUpdateUxPrefs,
  onOverlayBlockingChange,
  audioSettings,
  onUpdateAudioSettings,
  onPlaySfx,
  onExportSave,
  onTriggerShiftHandover,
  onSelectHardware,
  onSelectRack,
  onFocusChange,
  onDispatch,
  onReset,
  onSignOut,
  onManualSave,
  initialOpenTab = null,
  initialOpsSubTab = 'traffic',
  initialOpenNews = false,
  initialDebugSession = null,
}: HudOverlayProps) {
  const [openTab, setOpenTab] = useState<DrawerTab>(initialOpenTab);
  const [opsSubTab, setOpsSubTab] = useState<OpsSubTab>(initialOpsSubTab);
  const [eraSheetTab, setEraSheetTab] = useState<EraSheetTab>('era');
  const [shopCategory, setShopCategory] = useState<
    'all' | 'compute' | 'network' | 'cooling' | 'power' | 'racks'
  >('all');
  const [logFilter, setLogFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERR'>(
    'ALL',
  );
  const [alertCycleIndex, setAlertCycleIndex] = useState(0);
  const [seenAchievementCount, setSeenAchievementCount] = useState<number>(
    () => gameState.achievements.unlocked.length,
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [tempBreakdownOpen, setTempBreakdownOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(initialOpenNews);
  const [postmortemOpen, setPostmortemOpen] = useState(false);
  const [eraTransitionBanner, setEraTransitionBanner] = useState<
    GameState['currentEra'] | null
  >(null);
  const prevEraRef = useRef<GameState['currentEra']>(gameState.currentEra);

  useEffect(() => {
    if (gameState.currentEra > prevEraRef.current) {
      setEraTransitionBanner(gameState.currentEra);
      onPlaySfx?.('milestone_chime');
    }
    prevEraRef.current = gameState.currentEra;
  }, [gameState.currentEra, onPlaySfx]);

  const currentNewsKey = `${gameState.worldEventHistory.length}:${gameState.activeWorldEvent.id}`;
  const [lastReadNewsKey, setLastReadNewsKey] = useState<string>(() =>
    gameState.tick === 0 || initialOpenNews ? currentNewsKey : '',
  );

  const [newsToast, setNewsToast] = useState<{
    readonly headline: string;
    readonly badgeIcon: '⚡' | '🛒' | '📈';
    readonly badgeText: string;
    readonly badgeTone: MarketDeltaTone;
  } | null>(null);

  const prevWorldEventKeyRef = useRef<string>(currentNewsKey);
  const prevWorldHistoryLenRef = useRef<number>(
    gameState.worldEventHistory.length,
  );
  const [debugSession, setDebugSession] = useState<{
    readonly incidentId: string;
    readonly hardwareId: string;
    readonly hostname: string;
  } | null>(initialDebugSession);

  const hasUnreadNews =
    gameState.tick > 0 && currentNewsKey !== lastReadNewsKey && !newsOpen;

  const unlockedAchievementCount = gameState.achievements.unlocked.length;
  const pendingAchievement =
    unlockedAchievementCount > seenAchievementCount &&
    gameState.achievements.lastUnlockedId !== null
      ? ACHIEVEMENTS_BY_ID[gameState.achievements.lastUnlockedId]
      : null;

  const dismissAchievementToast = (): void => {
    setSeenAchievementCount(unlockedAchievementCount);
  };

  const openAchievementsGallery = (): void => {
    onPlaySfx?.('ui_click');
    setSeenAchievementCount(unlockedAchievementCount);
    setTempBreakdownOpen(false);
    setEraSheetTab('achievements');
    setOpenTab('era');
  };

  const openWorldNews = (): void => {
    onPlaySfx?.('newspaper_rustle');
    setLastReadNewsKey(currentNewsKey);
    setNewsToast(null);
    setTempBreakdownOpen(false);
    setNewsOpen(true);
  };

  // Show a discrete non-blocking toast whenever a fresh World News edition arrives
  useEffect(() => {
    const historyLen = gameState.worldEventHistory.length;
    const nextKey = `${historyLen}:${gameState.activeWorldEvent.id}`;
    if (
      gameState.tick === 0 ||
      historyLen < prevWorldHistoryLenRef.current
    ) {
      prevWorldEventKeyRef.current = nextKey;
      prevWorldHistoryLenRef.current = historyLen;
      setNewsToast(null);
      return;
    }
    if (nextKey !== prevWorldEventKeyRef.current) {
      prevWorldEventKeyRef.current = nextKey;
      prevWorldHistoryLenRef.current = historyLen;
      const badge = getNewsHudBadge(gameState.activeWorldEvent);
      setNewsToast({
        headline: gameState.activeWorldEvent.headline,
        badgeIcon: badge.icon,
        badgeText: badge.text,
        badgeTone: badge.tone,
      });
    }
  }, [
    gameState.activeWorldEvent,
    gameState.tick,
    gameState.worldEventHistory.length,
  ]);

  useEffect(() => {
    if (newsToast === null) return;
    const timer = window.setTimeout(() => {
      setNewsToast(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [newsToast]);

  // Automatically open the interactive front view or power sheet when nonce advances (no setState inside useEffect)
  const [prevNodeInspectNonce, setPrevNodeInspectNonce] =
    useState(nodeInspectNonce);
  if (nodeInspectNonce !== prevNodeInspectNonce) {
    setPrevNodeInspectNonce(nodeInspectNonce);
    if (
      debugSession === null &&
      nodeInspectNonce > 0 &&
      (selectedRackId !== null || selectedHardwareId !== null)
    ) {
      setOpenTab('node');
    }
  }

  const [prevPowerPanelNonce, setPrevPowerPanelNonce] =
    useState(powerPanelNonce);
  if (powerPanelNonce !== prevPowerPanelNonce) {
    setPrevPowerPanelNonce(powerPanelNonce);
    if (debugSession === null && powerPanelNonce > 0) {
      setOpenTab('power');
    }
  }

  // Notify App.tsx when a reading/decision overlay is open so Smart Auto-Pause can pause simulation cleanly
  useEffect(() => {
    if (!onOverlayBlockingChange) return;
    const isReadingOrDecisionOverlay =
      newsOpen ||
      postmortemOpen ||
      profileOpen ||
      gameState.offlineHandover.pendingReport !== null ||
      debugSession !== null ||
      openTab === 'shop' ||
      openTab === 'tech' ||
      openTab === 'ops' ||
      openTab === 'traffic' ||
      openTab === 'era';
    onOverlayBlockingChange(isReadingOrDecisionOverlay);
  }, [
    debugSession,
    gameState.offlineHandover.pendingReport,
    newsOpen,
    onOverlayBlockingChange,
    openTab,
    postmortemOpen,
    profileOpen,
  ]);

  const selectedUnit =
    gameState.hardware.find((h) => h.id === selectedHardwareId) ??
    gameState.hardware.find((h) => h.rackId === null) ??
    gameState.hardware[0] ??
    null;

  const resolvedRackId =
    selectedRackId ??
    (selectedUnit !== null && selectedUnit.rackId !== null
      ? selectedUnit.rackId
      : null);

  const selectedRackIndex =
    resolvedRackId !== null
      ? gameState.racks.findIndex((r) => r.id === resolvedRackId)
      : -1;
  const selectedRack =
    selectedRackIndex >= 0 ? gameState.racks[selectedRackIndex] : null;

  // Auto-advance contextual FTUE onboarding steps when inspecting Rack R1 or Electrical Panel
  useEffect(() => {
    if (gameState.onboarding.completed || gameState.onboarding.skipped) {
      return;
    }
    if (
      gameState.onboarding.currentStepId === 'step_inspect_rack' &&
      openTab === 'node' &&
      selectedRack !== null
    ) {
      onDispatch({
        type: 'ADVANCE_ONBOARDING_STEP',
        stepId: 'step_inspect_rack',
      });
    } else if (
      gameState.onboarding.currentStepId === 'step_power_oc' &&
      openTab === 'power'
    ) {
      onDispatch({
        type: 'ADVANCE_ONBOARDING_STEP',
        stepId: 'step_power_oc',
      });
    }
  }, [
    gameState.onboarding.completed,
    gameState.onboarding.currentStepId,
    gameState.onboarding.skipped,
    onDispatch,
    openTab,
    selectedRack,
  ]);

  // Keep canvas smooth camera zoom synchronized with Debug Terminal (DevOps Desk) or open front-view panel
  const activeFocusKind: CameraFocusTarget['kind'] | null =
    debugSession !== null
      ? 'desk'
      : openTab !== 'node'
        ? null
        : selectedRack !== null
          ? 'rack'
          : selectedUnit !== null
            ? 'hardware'
            : null;
  const activeFocusId: string | null =
    activeFocusKind === 'desk'
      ? 'devops_desk'
      : activeFocusKind === 'rack'
        ? (selectedRack?.id ?? null)
        : activeFocusKind === 'hardware'
          ? (selectedUnit?.id ?? null)
          : null;

  useEffect(() => {
    if (activeFocusKind === 'desk') {
      onFocusChange?.({ kind: 'desk', id: 'devops_desk' });
    } else if (activeFocusKind === 'rack' && activeFocusId !== null) {
      onFocusChange?.({ kind: 'rack', id: activeFocusId });
    } else if (activeFocusKind === 'hardware' && activeFocusId !== null) {
      onFocusChange?.({ kind: 'hardware', id: activeFocusId });
    } else {
      onFocusChange?.(null);
    }
  }, [activeFocusKind, activeFocusId, onFocusChange]);

  const activeIncident =
    (debugSession !== null
      ? gameState.activeIncidents.find(
          (inc) => inc.targetHardwareId === debugSession.hardwareId,
        )
      : undefined) ??
    gameState.activeIncidents[0] ??
    null;
  const activeIncidentTarget =
    activeIncident === null
      ? null
      : activeIncident.targetHardwareId !== null
        ? (gameState.hardware.find(
            (h) => h.id === activeIncident.targetHardwareId,
          ) ?? null)
        : activeIncident.rootCause !== null
          ? (gameState.hardware.find((h) => h.category === 'compute') ?? null)
          : null;
  const activeIncidentHostDown =
    activeIncident !== null &&
    isServerHostDown(activeIncident, activeIncidentTarget);
  const blindAlertLabel =
    activeIncident === null
      ? ''
      : activeIncident.rootCause !== null
        ? activeIncidentHostDown
          ? activeIncidentTarget
            ? `🔴 ${activeIncidentTarget.hostname} no responde`
            : '🔴 Host inaccesible (0 RPS)'
          : activeIncidentTarget
            ? `⚠️ Caída de RPS en ${activeIncidentTarget.hostname}`
            : `⚠️ ${activeIncident.symptomText}`
        : activeIncidentTarget
          ? `⚠️ ${activeIncident.symptomText} en ${activeIncidentTarget.hostname}`
          : `⚠️ ${activeIncident.symptomText}`;

  const handleGoToIncidentNode = (unit: HardwareInstance): void => {
    setDebugSession(null);
    setTempBreakdownOpen(false);
    if (unit.rackId !== null) {
      onSelectRack(unit.rackId);
    } else {
      onSelectHardware(unit.id);
    }
    setOpenTab('node');
  };

  const handleOpenDebug = (incidentId: string, unit: HardwareInstance): void => {
    setTempBreakdownOpen(false);
    setOpenTab(null);
    setDebugSession({
      incidentId,
      hardwareId: unit.id,
      hostname: unit.hostname,
    });
  };

  const handleCloseDebug = (): void => {
    setDebugSession(null);
    setOpenTab(null);
  };

  const toggleTab = (tab: Exclude<DrawerTab, null>): void => {
    onPlaySfx?.('ui_click');
    setTempBreakdownOpen(false);
    if (tab === 'era') {
      setEraSheetTab('era');
      setSeenAchievementCount(unlockedAchievementCount);
    }
    setOpenTab((current) => (current === tab ? null : tab));
  };

  const isOpsOpen = openTab === 'ops' || openTab === 'traffic';

  const openOpsDrawer = (subTab: OpsSubTab): void => {
    onPlaySfx?.('ui_click');
    setTempBreakdownOpen(false);
    if (isOpsOpen && opsSubTab === subTab) {
      setOpenTab(null);
      return;
    }
    setOpsSubTab(subTab);
    setOpenTab('ops');
  };

  const slaPct = gameState.sla.rollingSla * 100;
  const slaClass =
    slaPct >= 99 ? 'hud-val-ok' : slaPct >= 95 ? 'hud-val-warn' : 'hud-val-err';

  const tempClass =
    gameState.room.temperatureC >= 36
      ? 'hud-val-err'
      : gameState.room.temperatureC >= 28
        ? 'hud-val-warn'
        : 'hud-val-ok';

  const powerLoadRatio = gameState.room.powerLoadRatio;
  const powerPct = Math.max(0, Math.min(100, Math.round(powerLoadRatio * 100)));
  const isBreakerTripped = gameState.room.isBreakerTripped;
  const isUpsDischarging = gameState.room.upsDischargingWatts > 0.01;
  const newsBadge = getNewsHudBadge(gameState.activeWorldEvent);
  const newsElec = formatMarketMultiplier(
    gameState.activeWorldEvent.electricityMultiplier,
  );
  const newsHw = formatMarketMultiplier(
    gameState.activeWorldEvent.hardwarePriceMultiplier,
  );
  const hasHwPriceShift = newsHw.signedPercent !== 0;

  const powerState: 'ok' | 'warn' | 'err' =
    isBreakerTripped ||
    gameState.room.totalPowerWatts > gameState.room.contractedGridWatts + 1e-6 ||
    powerLoadRatio > POWER_CONFIG.overloadThresholdRatio
      ? 'err'
      : powerLoadRatio >= POWER_CONFIG.warningLoadRatio
        ? 'warn'
        : 'ok';
  const powerClass =
    powerState === 'err'
      ? 'hud-val-err'
      : powerState === 'warn'
        ? 'hud-val-warn'
        : 'hud-val-ok';

  const netDelta = gameState.economy.lastTickNetIncome;
  const moneyClass =
    gameState.money < 0
      ? 'hud-val-err'
      : netDelta >= 0
        ? 'hud-val-ok'
        : 'hud-val-warn';

  const {
    baseDemandRps,
    reputationMultiplier,
    incomingDemandRps,
    totalEdgeCapacityRps,
    trafficEnteringCpdRps,
    totalComputeCapacityRps,
    servedRps,
    droppedRps,
    bottleneck,
  } = gameState.trafficMetrics;
  const rpsDropRatio =
    incomingDemandRps > 0 ? droppedRps / incomingDemandRps : 0;
  const rpsState: 'ok' | 'warn' | 'err' =
    droppedRps > 0
      ? rpsDropRatio >= 0.15 || servedRps <= 0
        ? 'err'
        : 'warn'
      : 'ok';
  const rpsClass =
    rpsState === 'err'
      ? 'hud-val-err'
      : rpsState === 'warn'
        ? 'hud-val-warn'
        : '';

  const burnoutClass =
    gameState.engineer.burnout >= 80
      ? 'hud-val-err'
      : gameState.engineer.burnout >= 50
        ? 'hud-val-warn'
        : 'hud-val-ok';

  const isPaused = gameState.status === 'paused' || gameState.speed === 0;
  const activeRunSpeed: SimulationSpeed =
    gameState.speed === 2 || gameState.speed === 4 ? gameState.speed : 1;

  const handleTogglePause = (): void => {
    onPlaySfx?.('ui_click');
    if (isPaused) {
      onDispatch({ type: 'RESUME' });
      if (gameState.speed === 0) {
        onDispatch({ type: 'SET_SPEED', speed: 1 });
      }
    } else {
      onDispatch({ type: 'PAUSE' });
    }
  };

  const handleCycleSpeed = (): void => {
    onPlaySfx?.('ui_click');
    const idx = RUNNING_SPEED_CYCLE.indexOf(activeRunSpeed);
    const nextSpeed =
      RUNNING_SPEED_CYCLE[(idx + 1) % RUNNING_SPEED_CYCLE.length];
    if (isPaused) {
      onDispatch({ type: 'RESUME' });
    }
    onDispatch({ type: 'SET_SPEED', speed: nextSpeed });
  };

  const roomTierConfig = ROOM_TIERS_BY_TIER[gameState.room.roomTier];
  const unlockedWings = gameState.room.unlockedWings ?? ['wing_core'];
  const roomExpansionCfg = computeCampusCapacity(unlockedWings);
  const purchasableWings = getNextPurchasableWings(unlockedWings);
  const activeCommercialContracts = gameState.contracts.activeContracts.filter(
    (c) => !c.isStarterBaseline,
  );
  const activeCommercialCount = activeCommercialContracts.length;

  // Era-aware Shop & Tech catalogs dynamically driven from src/data/
  const visibleHardware = ALL_HARDWARE.filter(
    (item) =>
      item.era <= gameState.currentEra ||
      (item.requiredTechId !== null &&
        gameState.research.completedTechIds.includes(item.requiredTechId)),
  );
  const visibleTechTree = ALL_TECH_TREE.filter(
    (tech) => tech.era <= gameState.currentEra,
  );
  const completedVisibleTechCount = visibleTechTree.filter((tech) =>
    gameState.research.completedTechIds.includes(tech.id),
  ).length;

  const networkShopItems = visibleHardware
    .filter((item) => item.category === 'network')
    .sort((a, b) => {
      const aRank = a.mountType === 'floor' ? 0 : 1;
      const bRank = b.mountType === 'floor' ? 0 : 1;
      return aRank - bRank;
    });
  const serverShopItems = visibleHardware
    .filter((item) => item.category === 'compute')
    .sort((a, b) => {
      const aRank = a.mountType === 'rack' ? a.rackUnits : 99;
      const bRank = b.mountType === 'rack' ? b.rackUnits : 99;
      return aRank - bRank;
    });
  const powerShopItems = visibleHardware
    .filter((item) => item.category === 'power')
    .sort((a, b) => {
      const aRank = a.mountType === 'rack' ? 0 : 1;
      const bRank = b.mountType === 'rack' ? 0 : 1;
      return aRank - bRank;
    });
  const coolingShopItems = visibleHardware.filter(
    (item) => item.category === 'cooling',
  );

  const maxTorFreeUInAnyRack = gameState.racks.reduce(
    (max, r) => Math.max(max, r.torFreeU),
    0,
  );
  const maxPayloadFreeUInAnyRack = gameState.racks.reduce(
    (max, r) => Math.max(max, r.payloadFreeU),
    0,
  );
  const floorUpsOccupiedCount =
    gameState.hardware.filter(
      (u) => HARDWARE_BY_ID[u.hardwareId].mountType === 'power_zone',
    ).length +
    gameState.pendingDeliveries.filter(
      (d) => HARDWARE_BY_ID[d.hardwareId].mountType === 'power_zone',
    ).length;
  const floorTowersOccupiedCount =
    gameState.hardware.filter(
      (u) =>
        u.category === 'compute' &&
        HARDWARE_BY_ID[u.hardwareId].mountType === 'floor',
    ).length +
    gameState.pendingDeliveries.filter((d) => {
      const spec = HARDWARE_BY_ID[d.hardwareId];
      return spec.category === 'compute' && spec.mountType === 'floor';
    }).length;

  const recentLogs = gameState.logs.slice(-14).reverse();

  const doorDeliveries = gameState.pendingDeliveries.filter(
    (d) => d.status === 'DELIVERED_AT_DOOR',
  );
  const engineerBusy =
    gameState.engineer.activeTask !== null ||
    gameState.engineer.lockoutRemainingTicks > 0;
  const engineerBusyLabel =
    gameState.engineer.lockoutRemainingTicks > 0
      ? `Burnout (${gameState.engineer.lockoutRemainingTicks}t)`
      : 'DevOps ocupado';

  const handleOnboardingStepAction = (stepId: OnboardingStepId): void => {
    setTempBreakdownOpen(false);
    if (stepId === 'step_inspect_rack') {
      const firstRack = gameState.racks[0];
      if (firstRack) {
        onSelectRack(firstRack.id);
      }
      setOpenTab('node');
      onDispatch({
        type: 'ADVANCE_ONBOARDING_STEP',
        stepId: 'step_inspect_rack',
      });
      return;
    }
    if (stepId === 'step_order_install') {
      if (doorDeliveries.length > 0 && !engineerBusy) {
        onDispatch({
          type: 'START_INSTALL_DELIVERY',
          deliveryId: doorDeliveries[0].id,
        });
      } else {
        setOpenTab('shop');
      }
      return;
    }
    if (stepId === 'step_power_oc') {
      setOpenTab('power');
      onDispatch({
        type: 'ADVANCE_ONBOARDING_STEP',
        stepId: 'step_power_oc',
      });
      return;
    }
    if (stepId === 'step_news_contract') {
      setOpsSubTab('contracts');
      setOpenTab('ops');
      return;
    }
    if (stepId === 'step_ssh_debug') {
      const diagInc = gameState.activeIncidents.find(
        (inc) => inc.rootCause !== null && inc.targetHardwareId !== null,
      );
      const targetUnit =
        diagInc?.targetHardwareId !== null && diagInc !== undefined
          ? gameState.hardware.find((h) => h.id === diagInc.targetHardwareId)
          : undefined;
      if (diagInc && targetUnit) {
        handleOpenDebug(diagInc.id, targetUnit);
      } else {
        onDispatch({ type: 'COMPLETE_ONBOARDING' });
      }
    }
  };

  const handleOnboardingSkip = (): void => {
    onDispatch({ type: 'SKIP_ONBOARDING' });
  };

  const getDeliveryDestinationLabel = (
    delivery: GameState['pendingDeliveries'][number],
  ): string => {
    if (delivery.targetRackId !== null) {
      const idx = gameState.racks.findIndex((r) => r.id === delivery.targetRackId);
      return idx >= 0 ? `Rack R${idx + 1}` : 'Armario 10U';
    }
    const spec = HARDWARE_BY_ID[delivery.hardwareId];
    if (spec.mountType === 'wall') return 'Pared A/C';
    if (spec.mountType === 'power_zone') return 'Zona Energía';
    if (spec.category === 'network') return 'Entrada Edge';
    return 'Suelo CPD';
  };

  const renderItemPendingBadges = (hardwareId: string) => {
    const itemDeliveries = gameState.pendingDeliveries.filter(
      (d) => d.hardwareId === hardwareId,
    );
    if (itemDeliveries.length === 0) return null;
    const readyAtDoor = itemDeliveries.find(
      (d) => d.status === 'DELIVERED_AT_DOOR',
    );
    const installing = itemDeliveries.find((d) => d.status === 'INSTALLING');
    const inTransit = itemDeliveries.filter((d) => d.status === 'IN_TRANSIT');

    return (
      <div className="hud-badge-row">
        {inTransit.map((d) => (
          <span key={d.id} className="hud-badge hud-badge-u">
            📦 En reparto... {d.remainingTicks}t
          </span>
        ))}
        {installing ? (
          <span className="hud-badge hud-badge-installing">
            🔧 Instalando... {installing.remainingInstallTicks}t
          </span>
        ) : null}
        {readyAtDoor ? (
          <button
            type="button"
            className="hud-btn hud-btn-door"
            disabled={engineerBusy}
            onClick={() =>
              onDispatch({
                type: 'START_INSTALL_DELIVERY',
                deliveryId: readyAtDoor.id,
              })
            }
          >
            {engineerBusy ? engineerBusyLabel : 'Listo en puerta 🔧'}
          </button>
        ) : null}
      </div>
    );
  };

  const showTempPopover =
    tempBreakdownOpen &&
    openTab === null &&
    !newsOpen &&
    !profileOpen &&
    debugSession === null;

  // Unified single-slot priority toast queue (max 1 visible at a time, z-index 35)
  const renderUnifiedToast = () => {
    if (debugSession !== null || newsOpen || profileOpen) {
      return null;
    }

    if (externalNotice) {
      return (
        <div className="hud-toast-slot" data-testid="hud-toast-slot">
          <div className="hud-toast-notice" role="status" aria-live="polite">
            <span className="hud-toast-notice-text">{externalNotice}</span>
            {onDismissExternalNotice ? (
              <button
                type="button"
                className="hud-btn hud-btn-ghost hud-toast-dismiss"
                onClick={onDismissExternalNotice}
                aria-label="Cerrar aviso"
              >
                OK
              </button>
            ) : null}
          </div>
        </div>
      );
    }

    if (pendingAchievement !== null) {
      return (
        <div className="hud-toast-slot" data-testid="hud-toast-slot">
          <div
            className="hud-ach-toast"
            role="status"
            aria-live="polite"
            data-testid="achievement-toast"
          >
            <button
              type="button"
              className="hud-ach-toast-main"
              onClick={openAchievementsGallery}
              aria-label={`Logro desbloqueado: ${pendingAchievement.title}. Toca para ver logros`}
            >
              <span className="hud-ach-toast-icon" aria-hidden="true">
                {pendingAchievement.icon}
              </span>
              <span className="hud-ach-toast-copy">
                <span className="hud-ach-toast-kicker">
                  🏆 LOGRO DESBLOQUEADO
                </span>
                <span className="hud-ach-toast-title">
                  {pendingAchievement.title}
                </span>
              </span>
              <span className="hud-ach-toast-pts">
                +{pendingAchievement.points} pts
              </span>
            </button>
            <button
              type="button"
              className="hud-ach-toast-dismiss"
              aria-label="Cerrar aviso de logro"
              onClick={dismissAchievementToast}
            >
              ✕
            </button>
          </div>
        </div>
      );
    }

    if (newsToast !== null) {
      return (
        <div className="hud-toast-slot" data-testid="hud-toast-slot">
          <button
            type="button"
            className="hud-news-toast"
            role="status"
            aria-live="polite"
            aria-label={`Nueva edición: ${newsToast.headline}. Toca para abrir El Diario del Silicio`}
            onClick={openWorldNews}
          >
            <span className="hud-news-toast-icon" aria-hidden="true">
              📰
            </span>
            <span className="hud-news-toast-headline">{newsToast.headline}</span>
            <span
              className={`hud-news-toast-delta hud-news-toast-delta-${newsToast.badgeTone}`}
            >
              {newsToast.badgeIcon} {newsToast.badgeText}
            </span>
          </button>
        </div>
      );
    }

    if (gameState.engineer.activeTask) {
      return (
        <div className="hud-toast-slot" data-testid="hud-toast-slot">
          <div className="hud-feedback-toast" role="status">
            Tarea: {gameState.engineer.activeTask.label} (
            {gameState.engineer.activeTask.remainingTicks}t)
          </div>
        </div>
      );
    }

    if (gameState.lastActionResult && !gameState.lastActionResult.accepted) {
      return (
        <div className="hud-toast-slot" data-testid="hud-toast-slot">
          <div className="hud-feedback-toast" role="status">
            {gameState.lastActionResult.reason ?? 'Acción no disponible'}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="hud-root" aria-label="HUD de telemetría y controles">
      <div>
        <header className="hud-top">
          {/* Row 1 (44px): Era Hex · Money · Speed/Pause/Audio/Gear */}
          <div className="hud-top-row hud-top-row-primary">
            <button
              type="button"
              className={`hud-pill hud-pill-btn hud-pill-era ${
                gameState.eraProgress.canAdvance ? 'hud-pill-era-ready' : ''
              } ${openTab === 'era' ? 'hud-pill-btn-active' : ''}`}
              aria-expanded={openTab === 'era'}
              aria-controls="era-progress-sheet"
              aria-label={`Era ${gameState.currentEra} · Tick ${gameState.tick}${gameState.eraProgress.canAdvance ? ' · Lista para avanzar' : ''} — Abrir Progreso de Era`}
              onClick={() => toggleTab('era')}
            >
              <span className="hud-era-hex" aria-hidden="true">
                {gameState.currentEra}
              </span>
              <span className="hud-era-label">
                <span className="hud-era-label-short">
                  E{gameState.currentEra}
                  {gameState.eraProgress.canAdvance ? '↑' : ''}
                </span>
                <span className="hud-era-label-wide">
                  ERA {gameState.currentEra}
                  {gameState.eraProgress.canAdvance ? ' ↑' : ''}
                </span>
              </span>
            </button>

            <span
              className="hud-pill hud-pill-money"
              aria-label={`Presupuesto $${Math.round(gameState.money)}, balance ${netDelta >= 0 ? '+' : ''}${netDelta.toFixed(1)} por tick`}
            >
              <span className="hud-money-main">
                <IconCash size={14} />
                <span className={`hud-pill-value hud-pixel-num ${moneyClass}`}>
                  ${Math.round(gameState.money).toLocaleString('en-US')}
                </span>
              </span>
              <span
                className={`hud-net-delta ${netDelta >= 0 ? 'hud-val-ok' : 'hud-val-err'}`}
              >
                {netDelta >= 0 ? '+' : ''}
                {netDelta.toFixed(1)}/t
              </span>
            </span>

            <div className="hud-top-controls">
              {/* Compact 2-button speed controls for 375px–559px portrait phones */}
              <div
                className="hud-speed-group hud-speed-group-compact"
                role="group"
                aria-label="Control compacto de velocidad"
              >
                <button
                  type="button"
                  className={`hud-btn hud-btn-speed ${isPaused ? 'hud-btn-active' : ''}`}
                  aria-pressed={isPaused}
                  aria-label={isPaused ? 'Reanudar simulación' : 'Pausar simulación'}
                  onClick={handleTogglePause}
                >
                  {isPaused ? <IconPlay size={14} /> : <IconPause size={14} />}
                </button>
                <button
                  type="button"
                  className={`hud-btn hud-btn-speed hud-btn-speed-cycle ${!isPaused ? 'hud-btn-active' : ''}`}
                  aria-label={`Velocidad ${activeRunSpeed}x — Tocar para cambiar`}
                  onClick={handleCycleSpeed}
                >
                  <IconSpeed size={12} />
                  <span className="hud-speed-label">{activeRunSpeed}x</span>
                </button>
              </div>

              {/* Full 4-button speed group for wider viewports (>= 560px) */}
              <div
                className="hud-speed-group hud-speed-group-wide"
                role="group"
                aria-label="Velocidad de simulación"
              >
                {SPEED_OPTIONS.map(({ speed, label }) => {
                  const isActive =
                    speed === 0
                      ? isPaused
                      : gameState.status === 'running' &&
                        gameState.speed === speed;

                  return (
                    <button
                      key={speed}
                      type="button"
                      className={`hud-btn hud-btn-speed ${isActive ? 'hud-btn-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => {
                        if (speed === 0) {
                          onDispatch({ type: 'PAUSE' });
                        } else {
                          if (gameState.status === 'paused') {
                            onDispatch({ type: 'RESUME' });
                          }
                          onDispatch({ type: 'SET_SPEED', speed });
                        }
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {audioSettings && onUpdateAudioSettings ? (
                <button
                  type="button"
                  className={`hud-btn hud-btn-mute ${audioSettings.muted ? 'hud-btn-danger' : ''}`}
                  aria-pressed={audioSettings.muted}
                  aria-label={
                    audioSettings.muted
                      ? 'Activar sonido'
                      : 'Silenciar sonido rápidamente'
                  }
                  onClick={() =>
                    onUpdateAudioSettings({ muted: !audioSettings.muted })
                  }
                >
                  {audioSettings.muted ? (
                    <IconSoundOff size={15} />
                  ) : (
                    <IconSoundOn size={15} />
                  )}
                </button>
              ) : null}

              <button
                type="button"
                className={`hud-btn hud-btn-profile ${profileOpen ? 'hud-btn-active' : ''}`}
                aria-expanded={profileOpen}
                aria-controls="profile-auth-sheet"
                aria-label={
                  authUser
                    ? `Perfil ${authUser.username} · ${
                        syncStatus === 'syncing'
                          ? 'Sincronizando con la nube'
                          : syncStatus === 'synced'
                            ? 'Guardado en la nube'
                            : syncStatus === 'error'
                              ? 'Error al sincronizar'
                              : 'Guardado local'
                      }`
                    : 'Perfil y guardado (modo local)'
                }
                onClick={() => {
                  setTempBreakdownOpen(false);
                  setProfileOpen((prev) => !prev);
                }}
              >
                <span className="hud-profile-gear" aria-hidden="true">
                  <IconGear size={16} />
                </span>
                <span
                  className={`hud-sync-dot hud-sync-dot-${syncStatus}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Row 2 (44px): Power · Operations (SLA/RPS) · Thermal · World News */}
          <div className="hud-top-row hud-top-row-secondary">
            <button
              type="button"
              className={`hud-pill hud-pill-btn hud-pill-power ${
                powerState === 'err'
                  ? 'hud-pill-power-err'
                  : powerState === 'warn'
                    ? 'hud-pill-power-warn'
                    : ''
              } ${openTab === 'power' ? 'hud-pill-btn-active' : ''}`}
              aria-expanded={openTab === 'power'}
              aria-controls="power-panel-sheet"
              aria-label={`Energía ${Math.round(gameState.room.totalPowerWatts)}W de ${Math.round(gameState.room.contractedGridWatts)}W${isUpsDischarging ? ' · SAIs descargando' : ''}${isBreakerTripped ? ' · Plomos saltados' : ''} — Abrir Cuadro Eléctrico`}
              onClick={() => toggleTab('power')}
            >
              <IconBolt size={12} />
              <span className={`hud-pill-value hud-pixel-sm ${powerClass}`}>
                {formatCompactWatts(gameState.room.totalPowerWatts)}/
                {formatCompactWatts(gameState.room.contractedGridWatts)}W
              </span>
              <span className="sr-only">
                {Math.round(gameState.room.totalPowerWatts)}W /{' '}
                {Math.round(gameState.room.contractedGridWatts)}W
              </span>
              {isUpsDischarging ? (
                <span
                  className="hud-ups-discharge-dot"
                  aria-label="SAIs descargando"
                />
              ) : null}
              <span className="hud-pill-meter" aria-hidden="true">
                <span
                  className={`hud-power-fill hud-power-fill-${powerState}`}
                  style={{ width: `${powerPct}%` }}
                />
              </span>
            </button>

            <button
              type="button"
              data-tour="ops"
              className={`hud-pill hud-pill-btn hud-pill-ops ${
                rpsState === 'err'
                  ? 'hud-pill-rps-err'
                  : rpsState === 'warn'
                    ? 'hud-pill-rps-warn'
                    : ''
              } ${isOpsOpen ? 'hud-pill-btn-active' : ''}`}
              aria-expanded={isOpsOpen}
              aria-controls="traffic-monitor-sheet"
              aria-label={`Operaciones: SLA ${slaPct.toFixed(1)}%, Tráfico ${servedRps.toFixed(0)} de ${totalComputeCapacityRps.toFixed(0)} RPS — Abrir Operaciones`}
              onClick={() => openOpsDrawer('traffic')}
            >
              <IconCharts size={12} />
              <span className={`hud-pill-value hud-pixel-sm ${slaClass}`}>
                {slaPct.toFixed(0)}%
              </span>
              <span className="hud-pill-sep" aria-hidden="true">
                ·
              </span>
              <span className={`hud-pill-value hud-pixel-sm ${rpsClass}`}>
                {servedRps.toFixed(0)}r
              </span>
              <span className="hud-pill-meter" aria-hidden="true">
                <span
                  className={`hud-power-fill hud-power-fill-${rpsState}`}
                  style={{ width: `${Math.min(100, Math.round(slaPct))}%` }}
                />
              </span>
            </button>

            <button
              type="button"
              className={`hud-pill hud-pill-btn hud-pill-temp ${
                showTempPopover ? 'hud-pill-btn-active' : ''
              }`}
              aria-expanded={showTempPopover}
              aria-controls="temp-breakdown-popover"
              aria-label={`Temperatura ${gameState.room.temperatureC.toFixed(1)} grados — Ver desglose térmico`}
              onClick={() => {
                setOpenTab(null);
                setTempBreakdownOpen((prev) => !prev);
              }}
            >
              <IconThermo size={12} />
              <span className={`hud-pill-value hud-pixel-sm ${tempClass}`}>
                {gameState.room.temperatureC.toFixed(1)}°C
              </span>
            </button>

            <button
              type="button"
              data-tour="news"
              className={`hud-pill hud-pill-btn hud-pill-news hud-pill-news-${newsBadge.tone} ${
                newsOpen ? 'hud-pill-btn-active' : ''
              }`}
              aria-expanded={newsOpen}
              aria-controls="world-news-modal"
              aria-label={`Prensa y Mercado: ${gameState.activeWorldEvent.headline} · ${newsBadge.ariaDetail} · Luz ${newsElec.percentText} · Hardware ${newsHw.percentText} — Abrir El Diario del Silicio`}
              onClick={() => {
                if (newsOpen) {
                  setNewsOpen(false);
                } else {
                  openWorldNews();
                }
              }}
            >
              <IconNews size={12} />
              <span className="sr-only" aria-hidden="true">
                📰
              </span>
              <span
                className={`hud-pill-value hud-pixel-sm ${
                  newsBadge.tone === 'good'
                    ? 'hud-val-ok'
                    : newsBadge.tone === 'bad'
                      ? 'hud-val-err'
                      : ''
                }`}
              >
                {newsBadge.icon}
                {newsBadge.text}
              </span>
              {hasUnreadNews ? (
                <span
                  className="hud-news-unread-dot"
                  aria-label="Nueva edición sin leer"
                />
              ) : null}
            </button>
          </div>
        </header>

        {openTab === null &&
        debugSession === null &&
        !newsOpen &&
        !profileOpen &&
        viewLens === 'normal' &&
        gameState.okrs.activeOkr !== null ? (
          <div className="hud-sub-header">
            <SprintOkrCard
              okrs={gameState.okrs}
              onDispatch={onDispatch}
              variant="hud"
              onOpenOps={() => openOpsDrawer('traffic')}
            />
          </div>
        ) : null}

        {showTempPopover ? (() => {
          const heat = gameState.room.heatOutputUnits;
          const cool = gameState.room.coolingCapacityUnits;
          const totalThermal = Math.max(0.01, heat + cool);
          const heatSharePct = Math.round((heat / totalThermal) * 100);
          const coolSharePct = 100 - heatSharePct;
          const netHeat = heat - cool;
          const pue = gameState.room.pue;
          const pueHeatPenaltyPct = Math.max(
            0,
            Math.round(
              ((pue - POWER_CONFIG.pueMin) / POWER_CONFIG.pueMin) * 100,
            ),
          );
          const containmentBonusPct = Math.round(
            (THERMAL_CONFIG.coldAisleContainmentMultiplier - 1) * 100,
          );
          const coldAisleActive = gameState.room.hasColdAisleContainment;

          return (
            <section
              id="temp-breakdown-popover"
              className="hud-temp-popover"
              aria-label="Desglose térmico del CPD"
            >
              <div className="hud-temp-popover-head">
                <span className="hud-temp-popover-title">
                  <span>🌡 Balance Térmico</span>
                  <span className={tempClass}>
                    {gameState.room.temperatureC.toFixed(1)}°C
                  </span>
                </span>
                <button
                  type="button"
                  className="hud-btn"
                  aria-label="Cerrar desglose térmico"
                  onClick={() => setTempBreakdownOpen(false)}
                >
                  ✕
                </button>
              </div>

              <div
                className="hud-temp-balance-bar"
                aria-label={`Calor generado ${heat.toFixed(1)} frente a enfriamiento ${cool.toFixed(1)}`}
              >
                <span
                  className="hud-temp-balance-heat"
                  style={{ width: `${heatSharePct}%` }}
                />
                <span
                  className="hud-temp-balance-cool"
                  style={{ width: `${coolSharePct}%` }}
                />
              </div>

              <div className="hud-temp-grid">
                <div className="hud-temp-stat">
                  <span className="hud-temp-stat-label">Calor generado</span>
                  <span className="hud-temp-stat-val hud-val-warn">
                    +{heat.toFixed(1)} u
                  </span>
                  <span className="hud-temp-stat-sub">
                    {netHeat > 0.2
                      ? `Δ +${netHeat.toFixed(1)}u (subiendo)`
                      : netHeat < -0.2
                        ? `Δ ${netHeat.toFixed(1)}u (enfriando)`
                        : 'En equilibrio'}
                  </span>
                </div>

                <div className="hud-temp-stat">
                  <span className="hud-temp-stat-label">Enfriamiento total</span>
                  <span className="hud-temp-stat-val hud-val-ok">
                    -{cool.toFixed(1)} u
                  </span>
                  <span className="hud-temp-stat-sub">
                    Pasivo + A/C activos
                  </span>
                </div>

                <div className="hud-temp-stat">
                  <span className="hud-temp-stat-label">Suelo Frío Pro</span>
                  <span
                    className={`hud-temp-stat-val ${
                      coldAisleActive ? 'hud-val-ok' : ''
                    }`}
                  >
                    {coldAisleActive ? 'ACTIVO' : 'Inactivo'}
                  </span>
                  <span className="hud-temp-stat-sub">
                    {coldAisleActive
                      ? `+${containmentBonusPct}% eficiencia frío`
                      : 'Desbloqueable en I+D'}
                  </span>
                </div>

                <div className="hud-temp-stat">
                  <span className="hud-temp-stat-label">Penalización PUE</span>
                  <span
                    className={`hud-temp-stat-val ${
                      pueHeatPenaltyPct >= 15
                        ? 'hud-val-err'
                        : pueHeatPenaltyPct > 0
                          ? 'hud-val-warn'
                          : 'hud-val-ok'
                    }`}
                  >
                    {pue.toFixed(2)}×
                  </span>
                  <span className="hud-temp-stat-sub">
                    {pueHeatPenaltyPct > 0
                      ? `+${pueHeatPenaltyPct}% extra por calor`
                      : 'Sin penalización térmica'}
                  </span>
                </div>
              </div>

              {onSetViewLens ? (
                <button
                  type="button"
                  className={`hud-btn hud-temp-lens-btn ${
                    viewLens === 'thermal' ? 'hud-btn-active' : ''
                  }`}
                  aria-pressed={viewLens === 'thermal'}
                  onClick={() => {
                    onPlaySfx?.('ui_click');
                    onSetViewLens(viewLens === 'thermal' ? 'normal' : 'thermal');
                  }}
                >
                  {viewLens === 'thermal'
                    ? '👁 Cerrar Mapa Térmico'
                    : '🔥 Ver Mapa Térmico en Sala'}
                </button>
              ) : null}
            </section>
          );
        })() : null}

        {(() => {
          type SmartAlertId =
            | 'game_over'
            | 'breaker'
            | 'incident'
            | 'door'
            | 'autopause';
          const queuedAlerts: SmartAlertId[] = [];
          if (gameState.status === 'game_over') {
            queuedAlerts.push('game_over');
          } else {
            if (isBreakerTripped) {
              queuedAlerts.push('breaker');
            }
            if (activeIncident) {
              queuedAlerts.push('incident');
            }
            if (doorDeliveries.length > 0) {
              queuedAlerts.push('door');
            }
            if (
              isAutoPaused &&
              gameState.status === 'running' &&
              !gameState.financialCrisis.active
            ) {
              queuedAlerts.push('autopause');
            }
          }
          if (queuedAlerts.length === 0) return null;
          const safeIdx = alertCycleIndex % queuedAlerts.length;
          const currentAlert = queuedAlerts[safeIdx];
          const extraCount = queuedAlerts.length - 1;

          const cycleBtn =
            extraCount > 0 ? (
              <button
                type="button"
                className="hud-btn hud-alert-cycle-btn"
                data-testid="hud-alert-cycle-btn"
                aria-label={`Ver siguiente aviso (${extraCount} más)`}
                onClick={() =>
                  setAlertCycleIndex((prev) => (prev + 1) % queuedAlerts.length)
                }
              >
                +{extraCount}
              </button>
            ) : null;

          if (currentAlert === 'game_over') {
            return (
              <div
                className="hud-alert-banner"
                role="alert"
                data-testid="hud-smart-alert-bar"
              >
                <span className="hud-alert-text">
                  <IconAlert size={14} />{' '}
                  <span>
                    Partida terminada (
                    {gameState.gameOverReason ?? 'incidente crítico'}).
                  </span>
                </span>
                <button
                  type="button"
                  className="hud-btn hud-btn-active"
                  onClick={onReset}
                >
                  Reiniciar
                </button>
              </div>
            );
          }

          if (currentAlert === 'breaker') {
            return (
              <div
                className="hud-alert-banner hud-breaker-alert"
                role="alert"
                aria-live="assertive"
                data-testid="hud-smart-alert-bar"
              >
                <span className="hud-breaker-alert-text">
                  <IconBolt size={14} />{' '}
                  <strong>¡APAGÓN! Plomos saltados</strong>
                  {gameState.room.gridOutageRemainingTicks > 0
                    ? ` · Micro-corte (${gameState.room.gridOutageRemainingTicks}t)`
                    : ''}
                </span>
                <div className="hud-door-actions">
                  {cycleBtn}
                  <button
                    type="button"
                    className="hud-btn hud-btn-breaker"
                    onClick={() => onDispatch({ type: 'RESET_BREAKER' })}
                  >
                    <IconBolt size={14} /> Rearmar Cuadro
                  </button>
                </div>
              </div>
            );
          }

          if (currentAlert === 'incident' && activeIncident) {
            return (
              <div
                className="hud-alert-banner"
                role="alert"
                data-testid="hud-smart-alert-bar"
              >
                <span className="hud-alert-text">
                  <IconAlert size={14} />{' '}
                  <strong>{blindAlertLabel}</strong>
                  {gameState.activeIncidents.length > 1
                    ? ` (+${gameState.activeIncidents.length - 1})`
                    : ''}
                </span>
                <div className="hud-door-actions">
                  {cycleBtn}
                  {activeIncidentTarget !== null ? (
                    <button
                      type="button"
                      className="hud-btn hud-btn-danger hud-alert-action"
                      onClick={() => handleGoToIncidentNode(activeIncidentTarget)}
                    >
                      Ir al nodo
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="hud-btn hud-btn-danger hud-alert-action"
                      onClick={() =>
                        onDispatch({
                          type: 'RESOLVE_INCIDENT',
                          incidentInstanceId: activeIncident.id,
                        })
                      }
                    >
                      Resolver
                    </button>
                  )}
                </div>
              </div>
            );
          }

          if (currentAlert === 'door') {
            return (
              <div
                className="hud-door-alert"
                role="status"
                aria-live="polite"
                data-testid="hud-smart-alert-bar"
              >
                <span className="hud-door-alert-text">
                  <IconPackage size={14} />
                  <span>
                    {doorDeliveries.length === 1
                      ? `1 caja (${HARDWARE_BY_ID[doorDeliveries[0].hardwareId].name})`
                      : `${doorDeliveries.length} cajas en puerta`}
                  </span>
                </span>
                <div className="hud-door-actions">
                  {cycleBtn}
                  {doorDeliveries.length > 1 ? (
                    <button
                      type="button"
                      className="hud-btn hud-btn-door"
                      disabled={gameState.engineer.lockoutRemainingTicks > 0}
                      aria-label={`Instalar todas las ${doorDeliveries.length} cajas en puerta automáticamente`}
                      onClick={() =>
                        onDispatch({ type: 'INSTALL_ALL_DELIVERIES' })
                      }
                    >
                      {gameState.autoInstallQueueActive
                        ? 'Cola activa…'
                        : `Instalar (${doorDeliveries.length})`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="hud-btn hud-btn-door"
                      disabled={engineerBusy}
                      aria-label={`Enviar DevOps a instalar ${HARDWARE_BY_ID[doorDeliveries[0].hardwareId].name}`}
                      onClick={() =>
                        onDispatch({
                          type: 'START_INSTALL_DELIVERY',
                          deliveryId: doorDeliveries[0].id,
                        })
                      }
                    >
                      {engineerBusy ? engineerBusyLabel : 'Instalar'}
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              className="hud-autopause-banner"
              role="status"
              aria-live="polite"
              data-testid="hud-smart-alert-bar"
            >
              <span>⏸ Auto-pausa activa mientras revisas este panel</span>
              {cycleBtn}
            </div>
          );
        })()}
      </div>

      <div className="hud-bottom-stack">
        {renderUnifiedToast()}

        {debugSession === null &&
        !newsOpen &&
        !profileOpen &&
        openTab === null ? (
          <OnboardingOverlay
            onboarding={gameState.onboarding}
            onStepAction={handleOnboardingStepAction}
            onSkip={handleOnboardingSkip}
          />
        ) : null}

        {debugSession !== null ? (
          <DebugTerminalModal
            key={debugSession.incidentId}
            gameState={gameState}
            incidentId={debugSession.incidentId}
            hardwareId={debugSession.hardwareId}
            fallbackHostname={debugSession.hostname}
            onDispatch={onDispatch}
            onClose={handleCloseDebug}
            onPlaySfx={onPlaySfx}
          />
        ) : openTab === 'power' ? (
          <PowerPanelSheet
            gameState={gameState}
            onClose={() => setOpenTab(null)}
            onOpenShop={() => setOpenTab('shop')}
            onOpenNews={openWorldNews}
            onOpenTech={() => setOpenTab('tech')}
            onDispatch={onDispatch}
          />
        ) : openTab === 'era' ? (
          <EraProgressSheet
            key={eraSheetTab}
            gameState={gameState}
            initialTab={eraSheetTab}
            onDispatch={onDispatch}
            onOpenTech={() => setOpenTab('tech')}
            onClose={() => setOpenTab(null)}
          />
        ) : openTab === 'node' && selectedRack !== null ? (
          <RackFrontView
            gameState={gameState}
            rack={selectedRack}
            rackIndex={selectedRackIndex}
            onSelectRack={(rackId) => onSelectRack(rackId)}
            onClose={() => setOpenTab(null)}
            onOpenTech={() => setOpenTab('tech')}
            onOpenDebug={handleOpenDebug}
            onDispatch={onDispatch}
          />
        ) : openTab === 'node' && selectedUnit !== null ? (
          <EquipmentFrontView
            gameState={gameState}
            unit={selectedUnit}
            onSelectHardware={(id) => onSelectHardware(id)}
            onClose={() => setOpenTab(null)}
            onOpenDebug={handleOpenDebug}
            onDispatch={onDispatch}
          />
        ) : openTab !== null && openTab !== 'node' ? (
          <section
            id={isOpsOpen ? 'traffic-monitor-sheet' : undefined}
            className={`hud-drawer ${isOpsOpen ? 'hud-traffic-sheet' : ''}`}
            aria-label={
              isOpsOpen ? 'Operaciones: Tráfico, Contratos y Gráficas' : 'Panel operativo'
            }
          >
            {isOpsOpen ? (
              <div className="hud-sheet-handle" aria-hidden="true" />
            ) : null}
            <div className="hud-drawer-header">
              <h2 className="hud-drawer-title">
                {isOpsOpen
                  ? `Operaciones · T:${String(gameState.tick).padStart(4, '0')}`
                  : openTab === 'shop'
                    ? `Tienda Era ${gameState.currentEra} (${gameState.room.usedRackUnits}/${gameState.room.maxRackUnits}U · ${roomTierConfig.name})`
                    : openTab === 'tech'
                      ? `I+D Era ${gameState.currentEra} (${completedVisibleTechCount}/${visibleTechTree.length})`
                      : 'Consola Syslog'}
              </h2>
              <button
                type="button"
                className="hud-btn"
                aria-label="Cerrar panel"
                onClick={() => setOpenTab(null)}
              >
                ✕
              </button>
            </div>

            {isOpsOpen ? (
              <>
                <div
                  className="hud-ops-tabs"
                  role="tablist"
                  aria-label="Secciones de Operaciones"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={opsSubTab === 'traffic'}
                    className={`hud-btn hud-ops-tab ${
                      opsSubTab === 'traffic' ? 'hud-btn-active' : ''
                    }`}
                    onClick={() => setOpsSubTab('traffic')}
                  >
                    📊 Tráfico
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={opsSubTab === 'contracts'}
                    className={`hud-btn hud-ops-tab ${
                      opsSubTab === 'contracts' ? 'hud-btn-active' : ''
                    }`}
                    onClick={() => setOpsSubTab('contracts')}
                  >
                    📑 Contratos ({activeCommercialCount}/
                    {roomTierConfig.maxActiveContracts})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={opsSubTab === 'runbooks'}
                    className={`hud-btn hud-ops-tab ${
                      opsSubTab === 'runbooks' ? 'hud-btn-active' : ''
                    }`}
                    onClick={() => setOpsSubTab('runbooks')}
                  >
                    <IconAutomation size={13} /> Runbooks
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={opsSubTab === 'crew'}
                    className={`hud-btn hud-ops-tab ${
                      opsSubTab === 'crew' ? 'hud-btn-active' : ''
                    }`}
                    onClick={() => setOpsSubTab('crew')}
                  >
                    <IconCrew size={13} /> Equipo ({gameState.crew.members.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={opsSubTab === 'charts'}
                    className={`hud-btn hud-ops-tab ${
                      opsSubTab === 'charts' ? 'hud-btn-active' : ''
                    }`}
                    onClick={() => setOpsSubTab('charts')}
                  >
                    📈 Gráficas
                  </button>
                </div>

                {opsSubTab === 'traffic' ? (
                  <div className="hud-list">
                    <SprintOkrCard
                      okrs={gameState.okrs}
                      onDispatch={onDispatch}
                    />
                    <div className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">Demanda Exterior</span>
                        <span className="hud-card-sub">
                          {baseDemandRps.toFixed(1)} ×{' '}
                          {reputationMultiplier.toFixed(2)}x ={' '}
                          <strong>{incomingDemandRps.toFixed(1)} RPS</strong>
                        </span>
                        <div className="hud-badge-row">
                          {reputationMultiplier > 1.005 ? (
                            <span className="hud-badge hud-badge-ok">
                              ↑ Reputación subiendo clientes (+
                              {((reputationMultiplier - 1) * 100).toFixed(0)}%)
                            </span>
                          ) : reputationMultiplier < 0.995 ? (
                            <span className="hud-badge hud-badge-warn">
                              ↓ Reputación bajando clientes (
                              {((reputationMultiplier - 1) * 100).toFixed(0)}%)
                            </span>
                          ) : (
                            <span className="hud-badge">
                              • Demanda neutral (1.00x)
                            </span>
                          )}
                          <span className="hud-badge">
                            SLA {slaPct.toFixed(1)}% · Rep{' '}
                            {Math.round(gameState.sla.reputation)}/100
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="hud-card">
                      <div className="hud-card-meta">
                        <div className="hud-traffic-stage-row">
                          <span className="hud-card-title">
                            Entrada (Edge / FW)
                          </span>
                          <span className="hud-card-sub">
                            {Math.round(trafficEnteringCpdRps)} /{' '}
                            {Math.round(totalEdgeCapacityRps)} RPS
                          </span>
                        </div>
                        <div className="hud-traffic-bar" aria-hidden="true">
                          <div
                            className={`hud-traffic-fill ${
                              incomingDemandRps > totalEdgeCapacityRps
                                ? 'hud-traffic-fill-err'
                                : totalEdgeCapacityRps > 0 &&
                                    trafficEnteringCpdRps /
                                      totalEdgeCapacityRps >=
                                      0.85
                                  ? 'hud-traffic-fill-warn'
                                  : 'hud-traffic-fill-net'
                            }`}
                            style={{
                              width: `${
                                totalEdgeCapacityRps > 0
                                  ? Math.min(
                                      100,
                                      Math.round(
                                        (trafficEnteringCpdRps /
                                          totalEdgeCapacityRps) *
                                          100,
                                      ),
                                    )
                                  : 100
                              }%`,
                            }}
                          />
                        </div>
                        {incomingDemandRps > totalEdgeCapacityRps ? (
                          <span className="hud-badge hud-badge-err">
                            -
                            {(incomingDemandRps - trafficEnteringCpdRps).toFixed(
                              1,
                            )}{' '}
                            RPS saturados en Edge
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="hud-card">
                      <div className="hud-card-meta">
                        <div className="hud-traffic-stage-row">
                          <span className="hud-card-title">
                            Cómputo (Racks)
                          </span>
                          <span className="hud-card-sub">
                            {Math.round(servedRps)} /{' '}
                            {Math.round(totalComputeCapacityRps)} RPS
                          </span>
                        </div>
                        <div className="hud-traffic-bar" aria-hidden="true">
                          <div
                            className={`hud-traffic-fill ${
                              trafficEnteringCpdRps > totalComputeCapacityRps
                                ? 'hud-traffic-fill-err'
                                : totalComputeCapacityRps > 0 &&
                                    servedRps / totalComputeCapacityRps >= 0.85
                                  ? 'hud-traffic-fill-warn'
                                  : 'hud-traffic-fill-ok'
                            }`}
                            style={{
                              width: `${
                                totalComputeCapacityRps > 0
                                  ? Math.min(
                                      100,
                                      Math.round(
                                        (servedRps / totalComputeCapacityRps) *
                                          100,
                                      ),
                                    )
                                  : 100
                              }%`,
                            }}
                          />
                        </div>
                        {trafficEnteringCpdRps > totalComputeCapacityRps ? (
                          <span className="hud-badge hud-badge-err">
                            -
                            {(trafficEnteringCpdRps - servedRps).toFixed(1)} RPS
                            perdidos en Racks (503)
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div
                      className={`hud-card ${
                        bottleneck === 'none'
                          ? 'hud-tor-card'
                          : 'hud-traffic-diag-alert'
                      }`}
                    >
                      <div className="hud-card-meta">
                        <div className="hud-badge-row">
                          <span
                            className={`hud-badge ${
                              bottleneck === 'none'
                                ? 'hud-badge-ok'
                                : 'hud-badge-err'
                            }`}
                          >
                            {bottleneck === 'none'
                              ? '✓ Sistema holgado'
                              : bottleneck === 'edge'
                                ? '⚠ Cuello de botella en Edge'
                                : '⚠ Cuello de botella en Racks'}
                          </span>
                          {droppedRps > 0 ? (
                            <span className="hud-badge hud-badge-warn">
                              -{droppedRps.toFixed(1)} RPS perdidos
                            </span>
                          ) : null}
                        </div>
                        <span className="hud-card-sub">
                          {bottleneck === 'none'
                            ? 'Edge y Racks absorben toda la demanda actual sin errores 503.'
                            : bottleneck === 'edge'
                              ? `La demanda (${incomingDemandRps.toFixed(1)} RPS) supera la capacidad Edge (${Math.round(totalEdgeCapacityRps)} RPS). Añade otro Edge/FW o repara la acometida.`
                              : `Entran ${Math.round(trafficEnteringCpdRps)} RPS pero los racks procesan ${Math.round(totalComputeCapacityRps)} RPS. Añade servidores o mejora el Switch ToR.`}
                        </span>
                      </div>
                      {bottleneck !== 'none' ? (
                        <button
                          type="button"
                          className="hud-btn hud-btn-active"
                          onClick={() => setOpenTab('shop')}
                        >
                          {bottleneck === 'edge'
                            ? 'Escalar Edge'
                            : 'Escalar Racks'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : opsSubTab === 'contracts' ? (
                  <ContractsPanel
                    gameState={gameState}
                    onDispatch={onDispatch}
                  />
                ) : opsSubTab === 'runbooks' ? (
                  <RunbooksPanel
                    gameState={gameState}
                    onDispatch={onDispatch}
                    onOpenTech={() => setOpenTab('tech')}
                  />
                ) : opsSubTab === 'crew' ? (
                  <CrewPanel
                    gameState={gameState}
                    onDispatch={onDispatch}
                  />
                ) : (
                  <TelemetryCharts gameState={gameState} />
                )}
              </>
            ) : null}

            {openTab === 'shop' ? (() => {
              const renderPriceBadge = (
                baseCost: number,
                effectiveCost: number,
              ) => {
                if (!hasHwPriceShift || effectiveCost === baseCost) return null;
                return (
                  <span
                    className={`hud-badge ${
                      newsHw.tone === 'good' ? 'hud-badge-ok' : 'hud-badge-err'
                    }`}
                  >
                    📰 {newsHw.percentText}
                  </span>
                );
              };

              const renderButtonPrice = (
                baseCost: number,
                effectiveCost: number,
              ) => {
                if (!hasHwPriceShift || effectiveCost === baseCost) {
                  return `$${effectiveCost}`;
                }
                return (
                  <span className="hud-btn-price-wrap">
                    <s className="hud-price-strike">${baseCost}</s>
                    <span
                      className={`hud-price-live hud-price-live-${newsHw.tone}`}
                    >
                      ${effectiveCost}
                    </span>
                  </span>
                );
              };

              const showShopCat = (
                cat: 'compute' | 'network' | 'cooling' | 'power' | 'racks',
              ) => shopCategory === 'all' || shopCategory === cat;

              const shopTabs: readonly {
                readonly id:
                  | 'all'
                  | 'compute'
                  | 'network'
                  | 'cooling'
                  | 'power'
                  | 'racks';
                readonly label: string;
                readonly icon: React.ReactNode;
              }[] = [
                { id: 'all', label: 'Todos', icon: <IconShop size={13} /> },
                {
                  id: 'compute',
                  label: 'Servidores',
                  icon: <IconServer size={13} />,
                },
                { id: 'network', label: 'Red', icon: <IconNetwork size={13} /> },
                {
                  id: 'cooling',
                  label: 'Clima',
                  icon: <IconCooling size={13} />,
                },
                { id: 'power', label: 'Energía', icon: <IconBolt size={13} /> },
                { id: 'racks', label: 'Racks', icon: <IconRack size={13} /> },
              ];

              return (
                <div className="hud-list">
                  <div
                    className="hud-shop-tabs"
                    role="tablist"
                    aria-label="Categorías de la tienda"
                  >
                    {shopTabs.map((tab) => {
                      const active = shopCategory === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={`hud-btn hud-shop-tab-btn ${
                            active ? 'hud-btn-active' : ''
                          }`}
                          onClick={() => setShopCategory(tab.id)}
                        >
                          {tab.icon}
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {hasHwPriceShift ? (
                    <button
                      type="button"
                      className={`hud-shop-market-banner hud-shop-market-${newsHw.tone}`}
                      aria-label={`Noticia de mercado hardware: ${newsHw.percentText} (${newsHw.multiplierText}). Abrir periódico`}
                      onClick={openWorldNews}
                    >
                      <div className="hud-shop-market-head">
                        <span className="hud-shop-market-title">
                          📰 Mercado Hardware: {newsHw.percentText} (
                          {newsHw.multiplierText})
                        </span>
                        <span className="hud-shop-market-cta">Ver prensa →</span>
                      </div>
                      <span className="hud-shop-market-sub">
                        {gameState.activeWorldEvent.headline} ·{' '}
                        {gameState.activeWorldEvent.remainingTicks}t
                      </span>
                    </button>
                  ) : null}

                  {showShopCat('racks') &&
                  gameState.pendingDeliveries.length > 0 ? (
                    <>
                      <h3 className="hud-section-title">
                        Pedidos y Puerta ({gameState.pendingDeliveries.length})
                      </h3>
                      {gameState.pendingDeliveries.map((del) => {
                        const delSpec = HARDWARE_BY_ID[del.hardwareId];
                        const isAtDoor = del.status === 'DELIVERED_AT_DOOR';
                        const isInstalling = del.status === 'INSTALLING';
                        return (
                          <div
                            key={del.id}
                            className={`hud-card hud-card-delivery ${
                              isAtDoor
                                ? 'hud-card-delivery-door'
                                : isInstalling
                                  ? 'hud-card-delivery-installing'
                                  : ''
                            }`}
                          >
                            <div className="hud-card-meta">
                              <span className="hud-card-title">
                                {isInstalling ? '🔧' : '📦'} {delSpec.name}
                              </span>
                              <div className="hud-badge-row">
                                <span className="hud-badge hud-badge-u">
                                  Hueco: {getDeliveryDestinationLabel(del)}
                                </span>
                                {isInstalling ? (
                                  <span className="hud-badge hud-badge-installing">
                                    Instalando... {del.remainingInstallTicks}t
                                  </span>
                                ) : isAtDoor ? (
                                  <span className="hud-badge hud-badge-door">
                                    En puerta CPD
                                  </span>
                                ) : (
                                  <span className="hud-badge">
                                    En reparto... {del.remainingTicks}t
                                  </span>
                                )}
                              </div>
                            </div>
                            {isAtDoor ? (
                              <button
                                type="button"
                                className="hud-btn hud-btn-door"
                                disabled={engineerBusy}
                                onClick={() =>
                                  onDispatch({
                                    type: 'START_INSTALL_DELIVERY',
                                    deliveryId: del.id,
                                  })
                                }
                              >
                                {engineerBusy
                                  ? engineerBusyLabel
                                  : 'Listo en puerta 🔧'}
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </>
                  ) : null}

                  {showShopCat('racks') ? (
                    <>
                  <h3 className="hud-section-title">
                    Expansión Física del CPD
                  </h3>
                  <div
                    className="hud-card"
                    data-testid="shop-room-expansion-card"
                  >
                    <div className="hud-card-meta">
                      <span className="hud-card-title">
                        Campus Modular · {unlockedWings.length}/4 Alas
                      </span>
                      <div className="hud-badge-row">
                        <span className="hud-badge hud-badge-u">
                          {unlockedWings.length === 4 ? '24×24' : unlockedWings.length > 1 ? 'L / 24×24' : '12×12'}
                        </span>
                        <span className="hud-badge">
                          {roomExpansionCfg.maxCabinets} racks
                        </span>
                        <span className="hud-badge">
                          {roomExpansionCfg.maxCoolingSlots} A/C
                        </span>
                        <span className="hud-badge">
                          {roomExpansionCfg.maxFloorUps} SAI
                        </span>
                        <span className="hud-badge">
                          {roomExpansionCfg.maxFirewalls} FW
                        </span>
                        <span className="hud-badge">
                          {roomExpansionCfg.maxFloorTowers} torres
                        </span>
                      </div>
                      <span className="hud-card-sub">
                        {purchasableWings.length > 0
                          ? 'Desbloquea alas adyacentes tocando las parcelas en el mapa o aquí. Ningún objeto existente cambia de sitio.'
                          : 'Megacentro Tier-IV completado (todas las alas operativas).'}
                      </span>
                    </div>
                    {purchasableWings.length > 0 ? (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          minWidth: 132,
                        }}
                      >
                        {purchasableWings.map((wing, idx) => (
                          <button
                            key={wing.id}
                            type="button"
                            data-testid={
                              idx === 0
                                ? 'buy-room-expansion-btn'
                                : `buy-wing-${wing.id}-btn`
                            }
                            className="hud-btn hud-btn-active"
                            disabled={gameState.money < wing.purchaseCost}
                            onClick={() =>
                              onDispatch({
                                type: 'BUY_ROOM_WING',
                                wingId: wing.id,
                              })
                            }
                          >
                            + {wing.shortName} (${wing.purchaseCost.toLocaleString('en-US')})
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="hud-badge hud-badge-eff">
                        Campus Completo (4/4)
                      </span>
                    )}
                  </div>

                  <h3 className="hud-section-title">
                    Armarios (10U · 1U ToR + 9U Equipos)
                  </h3>
                  {ERA1_RACK_CABINETS.map((cabinet) => {
                    const effectiveCost = getEffectiveHardwarePrice(
                      cabinet.purchaseCost,
                      gameState.activeWorldEvent,
                    );
                    const canAfford = gameState.money >= effectiveCost;
                    const maxCabinetsForTier = roomExpansionCfg.maxCabinets;
                    const atMaxCabinets =
                      gameState.racks.length >= maxCabinetsForTier;
                    return (
                      <div key={cabinet.id} className="hud-card">
                        <div className="hud-card-meta">
                          <span className="hud-card-title">{cabinet.name}</span>
                          <div className="hud-badge-row">
                            <span className="hud-badge hud-badge-u">
                              +{cabinet.capacityU}U ({cabinet.torSlotU}U ToR +{' '}
                              {cabinet.payloadCapacityU}U)
                            </span>
                            <span className="hud-badge">
                              ⚡ {cabinet.powerDrawWatts}W
                            </span>
                            <span className="hud-badge">
                              {gameState.racks.length}/{maxCabinetsForTier} en
                              sala
                            </span>
                            {renderPriceBadge(
                              cabinet.purchaseCost,
                              effectiveCost,
                            )}
                          </div>
                          <span className="hud-card-sub">
                            1U superior exclusiva para Switch ToR + 9U
                            inferiores para servidores o SAI 2U · Mant. $
                            {cabinet.maintenanceCostPerTick.toFixed(2)}/t
                          </span>
                        </div>
                        <button
                          type="button"
                          className="hud-btn hud-btn-active"
                          disabled={!canAfford || atMaxCabinets}
                          onClick={() =>
                            onDispatch({
                              type: 'BUY_RACK_CABINET',
                              cabinetId: cabinet.id,
                            })
                          }
                        >
                          {atMaxCabinets ? (
                            'Sala llena'
                          ) : (
                            <>
                              Comprar Armario 10U (
                              {renderButtonPrice(
                                cabinet.purchaseCost,
                                effectiveCost,
                              )}
                              )
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}

                  {(gameState.currentEra >= 3 ||
                    gameState.research.completedTechIds.includes(
                      'tech_iac_blueprints',
                    )) ? (
                    <>
                      <h3 className="hud-section-title">
                        Blueprints IaC (1 Toque · -10% dto. · Envío 2x)
                      </h3>
                      {(
                        [
                          {
                            preset: 'k8s_pod_rack',
                            title: 'Blueprint Rack K8s (5U Completo)',
                            nodeId: 'hw_k8s_worker_node',
                            sub: 'Armario 10U + Switch ToR GbE + 2x Nodo Worker K8s (1.800 RPS)',
                          },
                          {
                            preset: 'ai_gpu_rack',
                            title: 'Blueprint Rack GPU/IA (5U Completo)',
                            nodeId: 'hw_gpu_ai_cluster',
                            sub: 'Armario 10U + Switch ToR GbE + 2x Rack GPU Tensor AI (3.700 RPS)',
                          },
                        ] as const
                      ).map((bp) => {
                        const bpUnlocked =
                          gameState.research.completedTechIds.includes(
                            'tech_iac_blueprints',
                          );
                        const nodeSpec = HARDWARE_BY_ID[bp.nodeId];
                        const nodeTechOk =
                          nodeSpec.requiredTechId === null ||
                          gameState.research.completedTechIds.includes(
                            nodeSpec.requiredTechId,
                          );
                        const rawCost =
                          getEffectiveHardwarePrice(
                            RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost,
                            gameState.activeWorldEvent,
                          ) +
                          getEffectiveHardwarePrice(
                            HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost,
                            gameState.activeWorldEvent,
                          ) +
                          getEffectiveHardwarePrice(
                            nodeSpec.purchaseCost,
                            gameState.activeWorldEvent,
                          ) *
                            2;
                        const bpCost = Math.round(
                          rawCost * (1 - IAC_BLUEPRINT_CONFIG.discountRatio),
                        );
                        const atCap =
                          gameState.racks.length >= roomExpansionCfg.maxCabinets;
                        const canDeploy =
                          bpUnlocked &&
                          nodeTechOk &&
                          !atCap &&
                          gameState.money >= bpCost;
                        return (
                          <div key={bp.preset} className="hud-card">
                            <div className="hud-card-meta">
                              <span className="hud-card-title">{bp.title}</span>
                              <div className="hud-badge-row">
                                <span className="hud-badge hud-badge-eff">
                                  IaC -10%
                                </span>
                                <span className="hud-badge">Envío 2x</span>
                                <span className="hud-badge">${bpCost}</span>
                              </div>
                              <span className="hud-card-sub">{bp.sub}</span>
                              {!bpUnlocked ? (
                                <span className="hud-badge hud-badge-warn">
                                  Requiere I+D: Blueprints IaC
                                </span>
                              ) : !nodeTechOk && nodeSpec.requiredTechId ? (
                                <span className="hud-badge hud-badge-warn">
                                  Requiere I+D:{' '}
                                  {TECH_BY_ID[nodeSpec.requiredTechId].name}
                                </span>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              className="hud-btn hud-btn-active"
                              disabled={!canDeploy}
                              data-testid={`iac-blueprint-${bp.preset}`}
                              onClick={() =>
                                onDispatch({
                                  type: 'DEPLOY_IAC_BLUEPRINT',
                                  preset: bp.preset,
                                })
                              }
                            >
                              {atCap
                                ? 'Sala llena'
                                : `Desplegar ($${bpCost})`}
                            </button>
                          </div>
                        );
                      })}
                    </>
                  ) : null}
                    </>
                  ) : null}

                  {showShopCat('network') ? (
                    <>
                  <h3 className="hud-section-title">
                    Red (Firewall Perimetral · Switch ToR 1U)
                  </h3>
                  {networkShopItems.map((item) => {
                    const isUnlocked =
                      item.requiredTechId === null ||
                      gameState.research.completedTechIds.includes(
                        item.requiredTechId,
                      );
                    const effectiveCost = getEffectiveHardwarePrice(
                      item.purchaseCost,
                      gameState.activeWorldEvent,
                    );
                    const canAfford = gameState.money >= effectiveCost;
                    const isPerimeter = item.mountType === 'floor';
                    const isTor = item.mountType === 'rack_tor';
                    const netMaxRps =
                      item.specs.kind === 'network' ? item.specs.maxRps : 0;
                    const perimeterAtCap =
                      isPerimeter &&
                      item.specs.kind === 'network' &&
                      item.specs.maxUnitsInRoom !== undefined &&
                      gameState.hardware.filter((u) => u.hardwareId === item.id)
                        .length +
                        gameState.pendingDeliveries.filter(
                          (d) => d.hardwareId === item.id,
                        ).length >=
                        item.specs.maxUnitsInRoom;
                    const needsTorSlot = isTor && maxTorFreeUInAnyRack < 1;

                    return (
                      <div key={item.id} className="hud-card">
                        <div className="hud-card-meta">
                          <span className="hud-card-title">{item.name}</span>
                          <div className="hud-badge-row">
                            <span className="hud-badge hud-badge-net">
                              {isPerimeter ? 'Perimetral (0U)' : 'ToR (1U Sup.)'}
                            </span>
                            <span className="hud-badge">{netMaxRps} RPS</span>
                            <span className="hud-badge">
                              ⚡ {item.powerDrawWatts}W
                            </span>
                            <span className="hud-badge">
                              Entrega {item.deliveryTicks}t
                            </span>
                            {renderPriceBadge(item.purchaseCost, effectiveCost)}
                          </div>
                          <span className="hud-card-sub">
                            {isPerimeter
                              ? 'Entrada CPD: filtra tráfico de Internet e incidentes de red (-20%).'
                              : 'Bahía 1U superior del armario: reparte tráfico a sus servidores.'}
                          </span>
                          {!isUnlocked && item.requiredTechId ? (
                            <span className="hud-badge hud-badge-warn">
                              Requiere I+D:{' '}
                              {TECH_BY_ID[item.requiredTechId].name}
                            </span>
                          ) : perimeterAtCap ? (
                            <span className="hud-badge hud-badge-warn">
                              Límite de Firewalls perimetrales alcanzado
                            </span>
                          ) : needsTorSlot ? (
                            <span className="hud-badge hud-badge-warn">
                              Sin bahía ToR libre: compra un Armario 10U
                            </span>
                          ) : null}
                          {renderItemPendingBadges(item.id)}
                        </div>
                        {!isUnlocked ? (
                          <button
                            type="button"
                            className="hud-btn"
                            onClick={() => setOpenTab('tech')}
                          >
                            Ir a I+D
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="hud-btn hud-btn-active"
                            disabled={
                              !canAfford || perimeterAtCap || needsTorSlot
                            }
                            onClick={() =>
                              onDispatch({
                                type: 'BUY_HARDWARE',
                                hardwareId: item.id,
                              })
                            }
                          >
                            {perimeterAtCap ? (
                              'Máx. entrada'
                            ) : needsTorSlot ? (
                              'Sin bahía ToR'
                            ) : (
                              <>
                                Pedir{' '}
                                {renderButtonPrice(
                                  item.purchaseCost,
                                  effectiveCost,
                                )}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}

                    </>
                  ) : null}

                  {showShopCat('compute') ? (
                    <>
                  <h3 className="hud-section-title">
                    Servidores (1U / 2U · Bahías Inferiores y Torres)
                  </h3>
                  {serverShopItems.map((item) => {
                    const isUnlocked =
                      item.requiredTechId === null ||
                      gameState.research.completedTechIds.includes(
                        item.requiredTechId,
                      );
                    const effectiveCost = getEffectiveHardwarePrice(
                      item.purchaseCost,
                      gameState.activeWorldEvent,
                    );
                    const canAfford = gameState.money >= effectiveCost;
                    const needsRackSpace =
                      item.mountType === 'rack' &&
                      maxPayloadFreeUInAnyRack < item.rackUnits;
                    const isFloorTower = item.mountType === 'floor';
                    const floorTowerAtCap =
                      isFloorTower &&
                      floorTowersOccupiedCount >=
                        roomExpansionCfg.maxFloorTowers;
                    const nominalRps =
                      item.specs.kind === 'compute' ? item.specs.nominalRps : 0;
                    const rpsPerWatt =
                      item.powerDrawWatts > 0
                        ? nominalRps / item.powerDrawWatts
                        : 0;
                    const is2uEnterprise = item.id === 'hw_rack_2u_ent';
                    const isBlade = item.id === 'hw_blade_hypervisor';
                    const sizeLabel =
                      item.mountType === 'rack'
                        ? `${item.rackUnits}U Inf.`
                        : 'Suelo (0U)';

                    return (
                      <div key={item.id} className="hud-card">
                        <div className="hud-card-meta">
                          <span className="hud-card-title">{item.name}</span>
                          <div className="hud-badge-row">
                            <span className="hud-badge hud-badge-u">
                              {sizeLabel}
                            </span>
                            <span className="hud-badge">{nominalRps} RPS</span>
                            <span className="hud-badge">
                              ⚡ {item.idlePowerDrawWatts}-{item.powerDrawWatts}W
                            </span>
                            <span className="hud-badge">
                              {rpsPerWatt.toFixed(2)} RPS/W
                            </span>
                            {isFloorTower ? (
                              <span className="hud-badge">
                                {floorTowersOccupiedCount}/
                                {roomExpansionCfg.maxFloorTowers} suelo
                              </span>
                            ) : null}
                            {is2uEnterprise ? (
                              <span className="hud-badge hud-badge-eff">
                                ★ -33% luz/RPS
                              </span>
                            ) : null}
                            {isBlade ? (
                              <span className="hud-badge hud-badge-eff">
                                ★ Era 2 Hipervisor
                              </span>
                            ) : null}
                            {item.id === 'hw_k8s_worker_node' ? (
                              <span className="hud-badge hud-badge-eff">
                                ★ Era 3 Kubernetes
                              </span>
                            ) : null}
                            {item.id === 'hw_gpu_ai_cluster' ? (
                              <span className="hud-badge hud-badge-eff">
                                ★ Era 4 GPU/IA
                              </span>
                            ) : null}
                            {renderPriceBadge(item.purchaseCost, effectiveCost)}
                          </div>
                          <span className="hud-card-sub">
                            Coste{' '}
                            {hasHwPriceShift &&
                            effectiveCost !== item.purchaseCost ? (
                              <>
                                <s className="hud-price-strike">
                                  ${item.purchaseCost}
                                </s>{' '}
                                <strong>${effectiveCost}</strong>
                              </>
                            ) : (
                              `$${effectiveCost}`
                            )}{' '}
                            · Entrega {item.deliveryTicks}t · Mant. $
                            {item.maintenanceCostPerTick.toFixed(2)}/t
                          </span>
                          {!isUnlocked && item.requiredTechId ? (
                            <span className="hud-badge hud-badge-warn">
                              Requiere I+D:{' '}
                              {TECH_BY_ID[item.requiredTechId].name}
                            </span>
                          ) : floorTowerAtCap ? (
                            <span className="hud-badge hud-badge-warn">
                              Suelo de Torres lleno (
                              {roomExpansionCfg.maxFloorTowers} máx.)
                            </span>
                          ) : needsRackSpace ? (
                            <span className="hud-badge hud-badge-warn">
                              Sin huecos en 9U inf.: compra Armario 10U o retira
                              SAI 2U
                            </span>
                          ) : null}
                          {renderItemPendingBadges(item.id)}
                        </div>
                        {!isUnlocked ? (
                          <button
                            type="button"
                            className="hud-btn"
                            onClick={() => setOpenTab('tech')}
                          >
                            Ir a I+D
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="hud-btn hud-btn-active"
                            disabled={
                              !canAfford || needsRackSpace || floorTowerAtCap
                            }
                            onClick={() =>
                              onDispatch({
                                type: 'BUY_SERVER',
                                hardwareId: item.id,
                              })
                            }
                          >
                            {floorTowerAtCap ? (
                              'Suelo lleno'
                            ) : needsRackSpace ? (
                              'Sin huecos 9U inf.'
                            ) : (
                              <>
                                Comprar {sizeLabel} (
                                {renderButtonPrice(
                                  item.purchaseCost,
                                  effectiveCost,
                                )}
                                )
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}

                    </>
                  ) : null}

                  {showShopCat('power') ? (
                    <>
                  <h3 className="hud-section-title">
                    Energía (SAI de Rack 2U · Zona de Energía / SAI de Suelo)
                  </h3>

                  {/* Mejora desbloqueable: Zona de Energía / SAI de Suelo */}
                  <div className="hud-card hud-card-power-zone">
                    <div className="hud-card-meta">
                      <span className="hud-card-title">
                        ⚡ Mejora: {TECH_BY_ID[POWER_ZONE_CONFIG.upgradeTechId].name}
                      </span>
                      <div className="hud-badge-row">
                        <span className="hud-badge hud-badge-ups">
                          {gameState.room.powerZoneUnlocked
                            ? '✓ Zona Desbloqueada'
                            : '🔒 Bloqueada'}
                        </span>
                        <span className="hud-badge">
                          {floorUpsOccupiedCount}/{roomExpansionCfg.maxFloorUps}{' '}
                          puestos suelo (0U)
                        </span>
                      </div>
                      <span className="hud-card-sub">
                        {gameState.room.powerZoneUnlocked
                          ? 'Zona externa activa: instala SAIs de suelo sin gastar Us en los armarios y retira los SAIs 2U de rack para meter más servidores.'
                          : 'Desbloquea una zona dedicada en el suelo del CPD para instalar SAIs centralizados (0U) fuera de los armarios.'}
                      </span>
                    </div>
                    {gameState.room.powerZoneUnlocked ? (
                      <span className="hud-badge hud-badge-eff">Activa</span>
                    ) : (
                      <button
                        type="button"
                        className="hud-btn hud-btn-active"
                        disabled={
                          gameState.money < POWER_ZONE_CONFIG.unlockCost
                        }
                        onClick={() =>
                          onDispatch({ type: 'BUY_POWER_ZONE_UPGRADE' })
                        }
                      >
                        Desbloquear (${POWER_ZONE_CONFIG.unlockCost})
                      </button>
                    )}
                  </div>

                  {powerShopItems.map((item) => {
                    const isFloorUps = item.mountType === 'power_zone';
                    const isUnlocked = isFloorUps
                      ? gameState.room.powerZoneUnlocked
                      : item.requiredTechId === null ||
                        gameState.research.completedTechIds.includes(
                          item.requiredTechId,
                        );
                    const effectiveCost = getEffectiveHardwarePrice(
                      item.purchaseCost,
                      gameState.activeWorldEvent,
                    );
                    const canAfford = gameState.money >= effectiveCost;
                    const needsRackSpace =
                      item.mountType === 'rack' &&
                      maxPayloadFreeUInAnyRack < item.rackUnits;
                    const powerZoneFull =
                      isFloorUps &&
                      floorUpsOccupiedCount >= roomExpansionCfg.maxFloorUps;
                    const backupWatts =
                      item.specs.kind === 'power'
                        ? item.specs.backupCapacityWatts
                        : 0;
                    const psuReductionPct =
                      item.specs.kind === 'power'
                        ? Math.round(
                            (1 - item.specs.psuFailureMultiplier) * 100,
                          )
                        : 0;

                    return (
                      <div key={item.id} className="hud-card">
                        <div className="hud-card-meta">
                          <span className="hud-card-title">{item.name}</span>
                          <div className="hud-badge-row">
                            <span className="hud-badge hud-badge-ups">
                              {isFloorUps
                                ? 'Zona Energía (0U)'
                                : `En Rack (${item.rackUnits}U Inf.)`}
                            </span>
                            <span className="hud-badge">
                              {backupWatts}W · PSU -{psuReductionPct}%
                            </span>
                            <span className="hud-badge">
                              ⚡ {item.powerDrawWatts}W
                            </span>
                            <span className="hud-badge">
                              Entrega {item.deliveryTicks}t
                            </span>
                            {renderPriceBadge(item.purchaseCost, effectiveCost)}
                          </div>
                          <span className="hud-card-sub">
                            {isFloorUps
                              ? 'Se instala en la zona externa del suelo del CPD sin consumir ninguna U en los armarios.'
                              : 'Fase inicial: se monta dentro de las 9U inferiores de un armario (ocupa 2U).'}
                          </span>
                          {!isUnlocked ? (
                            <span className="hud-badge hud-badge-warn">
                              🔒 Desbloquea primero la mejora Zona de Energía
                            </span>
                          ) : powerZoneFull ? (
                            <span className="hud-badge hud-badge-warn">
                              Zona de Energía llena ({roomExpansionCfg.maxFloorUps}{' '}
                              máx.)
                            </span>
                          ) : needsRackSpace ? (
                            <span className="hud-badge hud-badge-warn">
                              Sin 2U libres en bahías inf.: compra Armario 10U
                            </span>
                          ) : null}
                          {renderItemPendingBadges(item.id)}
                        </div>
                        <button
                          type="button"
                          className="hud-btn hud-btn-active"
                          disabled={
                            !isUnlocked ||
                            !canAfford ||
                            needsRackSpace ||
                            powerZoneFull
                          }
                          onClick={() =>
                            onDispatch({
                              type: 'BUY_HARDWARE',
                              hardwareId: item.id,
                            })
                          }
                        >
                          {!isUnlocked ? (
                            'Bloqueado'
                          ) : powerZoneFull ? (
                            'Zona llena'
                          ) : needsRackSpace ? (
                            'Sin 2U libres'
                          ) : (
                            <>
                              Pedir{' '}
                              {renderButtonPrice(
                                item.purchaseCost,
                                effectiveCost,
                              )}
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}

                    </>
                  ) : null}

                  {showShopCat('cooling') ? (
                    <>
                  <h3 className="hud-section-title">Climatización (Pared 0U)</h3>
                  {coolingShopItems.map((item) => {
                    const effectiveCost = getEffectiveHardwarePrice(
                      item.purchaseCost,
                      gameState.activeWorldEvent,
                    );
                    const canAfford = gameState.money >= effectiveCost;
                    const isUnlocked =
                      item.requiredTechId === null ||
                      gameState.research.completedTechIds.includes(
                        item.requiredTechId,
                      );
                    const requiredTechName =
                      item.requiredTechId !== null
                        ? TECH_BY_ID[item.requiredTechId].name
                        : null;
                    const totalCoolingSlotsUsed =
                      gameState.hardware.filter((u) => u.category === 'cooling')
                        .length +
                      gameState.pendingDeliveries.filter(
                        (d) =>
                          HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
                      ).length;
                    const maxCoolingSlots = roomExpansionCfg.maxCoolingSlots;
                    const coolingAtCap =
                      totalCoolingSlotsUsed >= maxCoolingSlots;

                    return (
                      <div key={item.id} className="hud-card">
                        <div className="hud-card-meta">
                          <span className="hud-card-title">{item.name}</span>
                          <div className="hud-badge-row">
                            <span className="hud-badge hud-badge-u">
                              Pared (0U)
                            </span>
                            <span className="hud-badge">
                              ❄ -{item.coolingCapacityUnits.toFixed(0)}u
                            </span>
                            <span className="hud-badge">
                              ⚡ {item.idlePowerDrawWatts}-{item.powerDrawWatts}W
                            </span>
                            <span className="hud-badge">
                              Entrega {item.deliveryTicks}t
                            </span>
                            {renderPriceBadge(item.purchaseCost, effectiveCost)}
                          </div>
                          {!isUnlocked && requiredTechName ? (
                            <span className="hud-badge hud-badge-warn">
                              🔒 Requiere I+D: {requiredTechName}
                            </span>
                          ) : coolingAtCap ? (
                            <span className="hud-badge hud-badge-warn">
                              Huecos murales llenos ({maxCoolingSlots}/
                              {maxCoolingSlots}) · Mejora desde el A/C
                            </span>
                          ) : null}
                          {renderItemPendingBadges(item.id)}
                        </div>
                        <button
                          type="button"
                          className="hud-btn hud-btn-active"
                          disabled={!isUnlocked || !canAfford || coolingAtCap}
                          onClick={() =>
                            onDispatch({
                              type: 'BUY_HARDWARE',
                              hardwareId: item.id,
                            })
                          }
                        >
                          {!isUnlocked ? (
                            'Bloqueado'
                          ) : coolingAtCap ? (
                            'Máx. pared'
                          ) : (
                            <>
                              Pedir{' '}
                              {renderButtonPrice(
                                item.purchaseCost,
                                effectiveCost,
                              )}
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}

                    </>
                  ) : null}

                  <div className="hud-card-sub">
                    Ciclo de facturación: {SIMULATION_CONFIG.billingCycleTicks}{' '}
                    ticks · Rep: {Math.round(gameState.sla.reputation)}/100
                  </div>
                </div>
              );
            })() : null}

            {openTab === 'tech' ? (
              <TechTreePanel
                gameState={gameState}
                visibleTechTree={visibleTechTree}
                onDispatch={onDispatch}
              />
            ) : null}

            {openTab === 'logs' ? (
              <div className="hud-log-panel">
                <div
                  className="hud-log-filters"
                  role="group"
                  aria-label="Filtrar eventos de syslog por severidad"
                >
                  {(['ALL', 'INFO', 'WARN', 'ERR'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`hud-btn hud-log-filter-btn hud-log-filter-${lvl.toLowerCase()} ${
                        logFilter === lvl ? 'hud-btn-active' : ''
                      }`}
                      aria-pressed={logFilter === lvl}
                      onClick={() => setLogFilter(lvl)}
                    >
                      {lvl === 'ALL' ? 'Todos' : lvl}
                    </button>
                  ))}
                </div>
                <div className="hud-log-list">
                  {recentLogs
                    .filter(
                      (entry) =>
                        logFilter === 'ALL' || entry.level === logFilter,
                    )
                    .map((entry) => (
                      <div
                        key={entry.id}
                        className={`hud-log-item hud-log-${entry.level.toLowerCase()}`}
                      >
                        <span className="hud-log-tick">
                          [T:{String(entry.tick).padStart(4, '0')}]
                        </span>{' '}
                        <span
                          className={`hud-log-badge hud-log-badge-${entry.level.toLowerCase()}`}
                        >
                          {entry.level}
                        </span>{' '}
                        <strong>{entry.source}:</strong> {entry.message}
                      </div>
                    ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {debugSession === null ? (() => {
          const hasAffordableTech =
            gameState.research.activeResearch === null &&
            visibleTechTree.some(
              (tech) =>
                !gameState.research.completedTechIds.includes(tech.id) &&
                tech.moneyCost <= gameState.money &&
                tech.prerequisites.every((req) =>
                  gameState.research.completedTechIds.includes(req),
                ),
            );
          const ownedHwIds = new Set(gameState.hardware.map((h) => h.hardwareId));
          const hasAffordableShopUpgrade =
            !gameState.eraProgress.canAdvance &&
            (visibleHardware.some(
              (item) =>
                !ownedHwIds.has(item.id) &&
                (item.requiredTechId === null ||
                  gameState.research.completedTechIds.includes(
                    item.requiredTechId,
                  )) &&
                getEffectiveHardwarePrice(
                  item.purchaseCost,
                  gameState.activeWorldEvent,
                ) <= gameState.money,
            ) ||
              (gameState.room.usedRackUnits >=
                Math.max(0, gameState.room.maxRackUnits - 1) &&
                gameState.racks.length < roomExpansionCfg.maxCabinets &&
                getEffectiveHardwarePrice(
                  ERA1_RACK_CABINETS[0]?.purchaseCost ?? 0,
                  gameState.activeWorldEvent,
                ) <= gameState.money));
          const upgradeTarget: 'shop' | 'tech' | null = hasAffordableTech
            ? 'tech'
            : hasAffordableShopUpgrade
              ? 'shop'
              : null;
          const showUpgradeCallout =
            upgradeTarget !== null &&
            openTab === null &&
            !newsOpen &&
            !profileOpen &&
            !postmortemOpen;
          const hasRecentErrLog = recentLogs.some((l) => l.level === 'ERR');

          return (
            <nav className="hud-dock" aria-label="Acciones rápidas">
              <div className="hud-dock-slot">
                {showUpgradeCallout && upgradeTarget === 'shop' ? (
                  <span
                    className="hud-upgrade-callout"
                    data-testid="dock-upgrade-callout"
                    aria-hidden="true"
                  >
                    ¡MEJORA!
                  </span>
                ) : null}
                <button
                  type="button"
                  data-tour="shop"
                  className={`hud-btn hud-dock-btn ${openTab === 'shop' ? 'hud-btn-active' : ''} ${
                    upgradeTarget === 'shop' ? 'hud-dock-btn-gold' : ''
                  }`}
                  onClick={() => toggleTab('shop')}
                >
                  <IconShop size={20} />
                  <span className="hud-dock-label">TIENDA</span>
                  {doorDeliveries.length > 0 ? (
                    <span className="hud-dock-badge hud-dock-badge-amber">
                      {doorDeliveries.length}
                    </span>
                  ) : null}
                </button>
              </div>

              <div className="hud-dock-slot">
                {showUpgradeCallout && upgradeTarget === 'tech' ? (
                  <span
                    className="hud-upgrade-callout"
                    data-testid="dock-upgrade-callout"
                    aria-hidden="true"
                  >
                    ¡MEJORA!
                  </span>
                ) : null}
                <button
                  type="button"
                  className={`hud-btn hud-dock-btn ${openTab === 'tech' ? 'hud-btn-active' : ''} ${
                    upgradeTarget === 'tech' ? 'hud-dock-btn-gold' : ''
                  }`}
                  onClick={() => toggleTab('tech')}
                >
                  <IconResearch size={20} />
                  <span className="hud-dock-label">I+D</span>
                  {gameState.research.activeResearch ? (
                    <span className="hud-dock-badge hud-dock-badge-cyan">
                      {gameState.research.activeResearch.remainingTicks}t
                    </span>
                  ) : null}
                </button>
              </div>

              <div className="hud-dock-slot">
                <button
                  type="button"
                  className={`hud-btn hud-dock-btn ${
                    isOpsOpen ? 'hud-btn-active' : ''
                  }`}
                  onClick={() => openOpsDrawer('contracts')}
                >
                  <IconContracts size={20} />
                  <span className="hud-dock-label">OPS</span>
                  <span className="hud-dock-badge">
                    {activeCommercialCount}/{roomTierConfig.maxActiveContracts}
                  </span>
                </button>
              </div>

              <div className="hud-dock-slot">
                <button
                  type="button"
                  className={`hud-btn hud-dock-btn ${openTab === 'logs' ? 'hud-btn-active' : ''}`}
                  onClick={() => toggleTab('logs')}
                >
                  <IconLogs size={20} />
                  <span className="hud-dock-label">LOGS</span>
                  {hasRecentErrLog ? (
                    <span
                      className="hud-dock-err-dot"
                      aria-label="Hay errores en el syslog"
                    />
                  ) : null}
                </button>
              </div>

              <div className="hud-dock-slot">
                <button
                  type="button"
                  className="hud-btn hud-dock-btn"
                  disabled={gameState.engineer.microBreakCooldownRemaining > 0}
                  aria-label={`Descanso Café · Estrés ${Math.round(gameState.engineer.burnout)}%`}
                  onClick={() => onDispatch({ type: 'TAKE_MICRO_BREAK' })}
                >
                  <IconCoffee size={20} />
                  <span className="hud-dock-label">CAFÉ</span>
                  {gameState.engineer.microBreakCooldownRemaining > 0 ? (
                    <span className="hud-dock-badge hud-dock-badge-cyan">
                      {gameState.engineer.microBreakCooldownRemaining}t
                    </span>
                  ) : (
                    <span className={`hud-dock-badge ${burnoutClass}`}>
                      {Math.round(gameState.engineer.burnout)}%
                    </span>
                  )}
                </button>
              </div>
            </nav>
          );
        })() : null}
      </div>

      <ProfileSheet
        isOpen={profileOpen}
        authUser={authUser}
        syncStatus={syncStatus}
        lastCloudSaveAt={lastCloudSaveAt}
        currentTick={gameState.tick}
        difficulty={gameState.difficulty}
        onChangeDifficulty={(difficulty) =>
          onDispatch({ type: 'SET_DIFFICULTY', difficulty })
        }
        uxPrefs={uxPrefs}
        onUpdateUxPrefs={onUpdateUxPrefs}
        audioSettings={audioSettings}
        onUpdateAudioSettings={onUpdateAudioSettings}
        onTestAudio={
          onPlaySfx ? () => onPlaySfx('milestone_chime') : undefined
        }
        onExportSave={onExportSave}
        onTriggerShiftHandover={onTriggerShiftHandover}
        onClose={() => setProfileOpen(false)}
        onSignOut={onSignOut}
        onManualSave={onManualSave}
        onReset={() => {
          setDebugSession(null);
          setNewsOpen(false);
          setNewsToast(null);
          setTempBreakdownOpen(false);
          setOpenTab(null);
          setEraSheetTab('era');
          setSeenAchievementCount(0);
          setLastReadNewsKey('');
          onReset();
        }}
      />

      {newsOpen ? (
        <WorldNewsModal
          gameState={gameState}
          onClose={() => {
            onPlaySfx?.('newspaper_rustle');
            setNewsOpen(false);
          }}
        />
      ) : null}

      {gameState.postmortems.pending !== null && !postmortemOpen ? (
        <button
          type="button"
          className="hud-btn hud-btn-active"
          data-testid="hud-postmortem-cta"
          style={{
            position: 'fixed',
            right: 'max(10px, env(safe-area-inset-right))',
            bottom: 'calc(76px + env(safe-area-inset-bottom))',
            zIndex: 32,
          }}
          onClick={() => setPostmortemOpen(true)}
        >
          <IconShield size={14} />
          <span>Postmortem</span>
        </button>
      ) : null}

      {postmortemOpen && gameState.postmortems.pending !== null ? (
        <PostmortemModal
          record={gameState.postmortems.pending}
          resilienceBonus={gameState.postmortems.resilienceBonus}
          onDispatch={onDispatch}
          onClose={() => setPostmortemOpen(false)}
        />
      ) : null}

      <FinancialCrisisModal
        gameState={gameState}
        onDispatch={onDispatch}
        onReset={() => {
          setDebugSession(null);
          setNewsOpen(false);
          setPostmortemOpen(false);
          setNewsToast(null);
          setTempBreakdownOpen(false);
          setOpenTab(null);
          setEraSheetTab('era');
          setSeenAchievementCount(0);
          setLastReadNewsKey('');
          onReset();
        }}
      />

      {gameState.offlineHandover.pendingReport !== null ? (
        <ShiftHandoverModal
          report={gameState.offlineHandover.pendingReport}
          onDismiss={() => onDispatch({ type: 'DISMISS_OFFLINE_HANDOVER' })}
        />
      ) : null}

      {eraTransitionBanner !== null ? (
        <div
          className="hud-era-banner-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Transición a Era ${eraTransitionBanner}`}
          data-testid="era-transition-banner"
        >
          <div className="hud-era-banner-card">
            <DevOpsPixelLogo size="compact" />
            <span className="hud-era-banner-kicker">
              ¡NUEVA ERA DESBLOQUEADA!
            </span>
            <h2 className="hud-era-banner-title">
              {ERAS_BY_ID[eraTransitionBanner].name}
            </h2>
            <p className="hud-era-banner-desc">
              {ERAS_BY_ID[eraTransitionBanner].summary}
            </p>
            <button
              type="button"
              className="hud-btn hud-era-banner-btn"
              onClick={() => setEraTransitionBanner(null)}
            >
              ¡Continuar!
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
