import { useEffect, useRef, useState } from 'react';
import type { CameraFocusTarget } from '../canvas/PixiCanvas.tsx';
import {
  ERA1_HARDWARE,
  ERA1_RACK_CABINETS,
  ERA1_TECH_TREE,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  SIMULATION_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import { getEffectiveHardwarePrice } from '../engine/index.ts';
import type {
  GameAction,
  GameState,
  HardwareInstance,
  SimulationSpeed,
} from '../engine/index.ts';
import {
  DebugTerminalModal,
  isServerHostDown,
} from './DebugTerminalModal.tsx';
import { EquipmentFrontView } from './EquipmentFrontView.tsx';
import { PowerPanelSheet } from './PowerPanelSheet.tsx';
import { getTariffUiMeta } from './tariffMeta.ts';
import {
  ProfileSheet,
  type AuthUserSummary,
  type CloudSyncStatus,
} from './ProfileSheet.tsx';
import { RackFrontView } from './RackFrontView.tsx';
import { WorldNewsModal } from './WorldNewsModal.tsx';
import { formatMarketMultiplier } from './worldNewsHelpers.ts';
import './hud.css';

interface HudOverlayProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly nodeInspectNonce?: number;
  readonly powerPanelNonce?: number;
  readonly authUser: AuthUserSummary | null;
  readonly syncStatus: CloudSyncStatus;
  readonly lastCloudSaveAt: string | null;
  readonly onSelectHardware: (id: string | null) => void;
  readonly onSelectRack: (rackId: string | null) => void;
  readonly onFocusChange?: (target: CameraFocusTarget | null) => void;
  readonly onDispatch: (action: GameAction) => void;
  readonly onReset: () => void;
  readonly onSignOut: () => Promise<void>;
  readonly onManualSave: () => Promise<void>;
  readonly initialOpenTab?: DrawerTab;
}

type DrawerTab = 'node' | 'shop' | 'tech' | 'logs' | 'traffic' | 'power' | null;

const SPEED_OPTIONS: readonly { readonly speed: SimulationSpeed; readonly label: string }[] = [
  { speed: 0, label: '||' },
  { speed: 1, label: '1x' },
  { speed: 2, label: '2x' },
  { speed: 4, label: '4x' },
];

export function HudOverlay({
  gameState,
  selectedHardwareId,
  selectedRackId,
  nodeInspectNonce = 0,
  powerPanelNonce = 0,
  authUser,
  syncStatus,
  lastCloudSaveAt,
  onSelectHardware,
  onSelectRack,
  onFocusChange,
  onDispatch,
  onReset,
  onSignOut,
  onManualSave,
  initialOpenTab = null,
}: HudOverlayProps) {
  const [openTab, setOpenTab] = useState<DrawerTab>(initialOpenTab);
  const [profileOpen, setProfileOpen] = useState(false);
  const [tempBreakdownOpen, setTempBreakdownOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [newsToast, setNewsToast] = useState<{
    readonly headline: string;
    readonly elecPercent: string;
    readonly elecTone: 'good' | 'bad' | 'neutral';
    readonly hwPercent: string;
    readonly hwTone: 'good' | 'bad' | 'neutral';
  } | null>(null);
  const prevWorldEventKeyRef = useRef<string>(
    `${gameState.worldEventHistory.length}:${gameState.activeWorldEvent.id}`,
  );
  const prevWorldHistoryLenRef = useRef<number>(
    gameState.worldEventHistory.length,
  );
  const [debugSession, setDebugSession] = useState<{
    readonly incidentId: string;
    readonly hardwareId: string;
    readonly hostname: string;
  } | null>(null);

  // Show a discrete non-blocking toast whenever a fresh World News edition arrives
  useEffect(() => {
    const historyLen = gameState.worldEventHistory.length;
    const currentKey = `${historyLen}:${gameState.activeWorldEvent.id}`;
    if (
      gameState.tick === 0 ||
      historyLen < prevWorldHistoryLenRef.current
    ) {
      prevWorldEventKeyRef.current = currentKey;
      prevWorldHistoryLenRef.current = historyLen;
      setNewsToast(null);
      return;
    }
    if (currentKey !== prevWorldEventKeyRef.current) {
      prevWorldEventKeyRef.current = currentKey;
      prevWorldHistoryLenRef.current = historyLen;
      const elec = formatMarketMultiplier(
        gameState.activeWorldEvent.electricityMultiplier,
      );
      const hw = formatMarketMultiplier(
        gameState.activeWorldEvent.hardwarePriceMultiplier,
      );
      setNewsToast({
        headline: gameState.activeWorldEvent.headline,
        elecPercent: elec.percentText,
        elecTone: elec.tone,
        hwPercent: hw.percentText,
        hwTone: hw.tone,
      });
    }
  }, [
    gameState.activeWorldEvent.electricityMultiplier,
    gameState.activeWorldEvent.hardwarePriceMultiplier,
    gameState.activeWorldEvent.headline,
    gameState.activeWorldEvent.id,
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

  // Automatically open the interactive front view when the user taps any rack or floor/wall equipment on the canvas
  useEffect(() => {
    if (
      debugSession === null &&
      nodeInspectNonce > 0 &&
      (selectedRackId !== null || selectedHardwareId !== null)
    ) {
      setOpenTab('node');
    }
  }, [debugSession, nodeInspectNonce, selectedRackId, selectedHardwareId]);

  // Open the Power & Electrical Panel Bottom Sheet when the user taps the wall electrical cabinet
  useEffect(() => {
    if (debugSession === null && powerPanelNonce > 0) {
      setOpenTab('power');
    }
  }, [debugSession, powerPanelNonce]);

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
  const tariffMeta = getTariffUiMeta(gameState.room.tariffPeriod);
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
    gameState.money < 0 ? 'hud-val-err' : netDelta >= 0 ? 'hud-val-ok' : 'hud-val-warn';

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

  const toggleTab = (tab: Exclude<DrawerTab, null>): void => {
    setOpenTab((current) => (current === tab ? null : tab));
  };

  // Shop catalog dynamically driven from src/data/ grouped by architectural role
  const networkShopItems = [...ERA1_HARDWARE]
    .filter((item) => item.category === 'network')
    .sort((a, b) => {
      const aRank = a.mountType === 'floor' ? 0 : 1;
      const bRank = b.mountType === 'floor' ? 0 : 1;
      return aRank - bRank;
    });
  const serverShopItems = [...ERA1_HARDWARE]
    .filter((item) => item.category === 'compute')
    .sort((a, b) => {
      const aRank = a.mountType === 'rack' ? a.rackUnits : 99;
      const bRank = b.mountType === 'rack' ? b.rackUnits : 99;
      return aRank - bRank;
    });
  const powerShopItems = [...ERA1_HARDWARE]
    .filter((item) => item.category === 'power')
    .sort((a, b) => {
      const aRank = a.mountType === 'rack' ? 0 : 1;
      const bRank = b.mountType === 'rack' ? 0 : 1;
      return aRank - bRank;
    });
  const coolingShopItems = ERA1_HARDWARE.filter(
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

  const getDeliveryDestinationLabel = (
    delivery: GameState['pendingDeliveries'][number],
  ): string => {
    if (delivery.targetRackId !== null) {
      const idx = gameState.racks.findIndex((r) => r.id === delivery.targetRackId);
      return idx >= 0 ? `Rack R${idx + 1}` : 'Armario 5U';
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

  return (
    <div className="hud-root" aria-label="HUD de telemetría y controles">
      <div>
        <header className="hud-top">
          <div className="hud-metrics">
            <span className="hud-pill hud-pill-era">
              Era 1 · T:{String(gameState.tick).padStart(4, '0')}
            </span>

            <span className="hud-pill" aria-label="Presupuesto y balance neto por tick">
              <span className="hud-pill-label">$</span>
              <span className={`hud-pill-value ${moneyClass}`}>
                {Math.round(gameState.money).toLocaleString('en-US')}
              </span>
              <span
                className={`hud-net-delta ${netDelta >= 0 ? 'hud-val-ok' : 'hud-val-warn'}`}
              >
                {netDelta >= 0 ? '+' : ''}
                {netDelta.toFixed(1)}/t
              </span>
            </span>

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
              aria-label={`Energía ${Math.round(gameState.room.totalPowerWatts)}W de ${Math.round(gameState.room.contractedGridWatts)}W · ${tariffMeta.fullName}${isUpsDischarging ? ' · SAIs descargando' : ''}${isBreakerTripped ? ' · Plomos saltados' : ''} — Abrir Cuadro Eléctrico`}
              onClick={() => toggleTab('power')}
            >
              <span className="hud-pill-label" aria-hidden="true">
                ⚡
              </span>
              <span className={`hud-pill-value ${powerClass}`}>
                {Math.round(gameState.room.totalPowerWatts)}W /{' '}
                {Math.round(gameState.room.contractedGridWatts)}W
              </span>
              <span
                className={`hud-tariff-chip hud-tariff-${tariffMeta.cssClass}`}
                aria-hidden="true"
              >
                {tariffMeta.shortCode}
              </span>
              {isUpsDischarging ? (
                <span
                  className="hud-ups-discharge-dot"
                  aria-label="SAIs descargando"
                />
              ) : null}
              <span className="hud-power-bar" aria-hidden="true">
                <span
                  className={`hud-power-fill hud-power-fill-${powerState}`}
                  style={{ width: `${powerPct}%` }}
                />
              </span>
            </button>

            <button
              type="button"
              className={`hud-pill hud-pill-btn hud-pill-news hud-pill-news-${newsElec.tone} ${
                newsOpen ? 'hud-pill-btn-active' : ''
              }`}
              aria-expanded={newsOpen}
              aria-controls="world-news-modal"
              aria-label={`Prensa y Mercado: ${gameState.activeWorldEvent.headline} · Luz ${newsElec.percentText} · Hardware ${newsHw.percentText} — Abrir El Diario del Silicio`}
              onClick={() => {
                setNewsToast(null);
                setTempBreakdownOpen(false);
                setNewsOpen((prev) => !prev);
              }}
            >
              <span className="hud-news-pill-icon" aria-hidden="true">
                📰
              </span>
              <span
                className={`hud-pill-value ${
                  newsElec.tone === 'good'
                    ? 'hud-val-ok'
                    : newsElec.tone === 'bad'
                      ? 'hud-val-err'
                      : ''
                }`}
              >
                {newsElec.percentText}
              </span>
            </button>

            <button
              type="button"
              className={`hud-pill hud-pill-btn ${openTab === 'traffic' ? 'hud-pill-btn-active' : ''}`}
              aria-expanded={openTab === 'traffic'}
              aria-controls="traffic-monitor-sheet"
              aria-label={`SLA ${slaPct.toFixed(1)}% — Abrir Monitor de Tráfico`}
              onClick={() => toggleTab('traffic')}
            >
              <span className="hud-pill-label">SLA</span>
              <span className={`hud-pill-value ${slaClass}`}>
                {slaPct.toFixed(1)}%
              </span>
            </button>

            <button
              type="button"
              className={`hud-pill hud-pill-btn ${
                rpsState === 'err'
                  ? 'hud-pill-rps-err'
                  : rpsState === 'warn'
                    ? 'hud-pill-rps-warn'
                    : ''
              } ${openTab === 'traffic' ? 'hud-pill-btn-active' : ''}`}
              aria-expanded={openTab === 'traffic'}
              aria-controls="traffic-monitor-sheet"
              aria-label={`Tráfico ${servedRps.toFixed(0)} de ${totalComputeCapacityRps.toFixed(0)} RPS — Abrir Monitor de Tráfico`}
              onClick={() => toggleTab('traffic')}
            >
              <span className="hud-pill-label">RPS</span>
              <span className={`hud-pill-value ${rpsClass}`}>
                {servedRps.toFixed(0)}/{totalComputeCapacityRps.toFixed(0)}
              </span>
            </button>

            <button
              type="button"
              className={`hud-pill hud-pill-btn ${tempBreakdownOpen ? 'hud-pill-btn-active' : ''}`}
              aria-expanded={tempBreakdownOpen}
              aria-controls="temp-breakdown-popover"
              aria-label={`Temperatura ${gameState.room.temperatureC.toFixed(1)} grados — Ver desglose térmico`}
              onClick={() => setTempBreakdownOpen((prev) => !prev)}
            >
              <span className="hud-pill-label">TEMP</span>
              <span className={`hud-pill-value ${tempClass}`}>
                {gameState.room.temperatureC.toFixed(1)}°C
              </span>
            </button>

            <span className="hud-pill">
              <span className="hud-pill-label">STRESS</span>
              <span className={`hud-pill-value ${burnoutClass}`}>
                {Math.round(gameState.engineer.burnout)}%
              </span>
            </span>
          </div>

          <div className="hud-top-controls">
            <div
              className="hud-speed-group"
              role="group"
              aria-label="Velocidad de simulación"
            >
              {SPEED_OPTIONS.map(({ speed, label }) => {
                const isActive =
                  speed === 0
                    ? gameState.status === 'paused' || gameState.speed === 0
                    : gameState.status === 'running' && gameState.speed === speed;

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
              onClick={() => setProfileOpen((prev) => !prev)}
            >
              <span className="hud-profile-cloud" aria-hidden="true">
                ☁️
              </span>
              <span
                className={`hud-sync-dot hud-sync-dot-${syncStatus}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </header>

        {tempBreakdownOpen ? (() => {
          const heat = gameState.room.heatOutputUnits;
          const cool = gameState.room.coolingCapacityUnits;
          const totalThermal = Math.max(0.01, heat + cool);
          const heatSharePct = Math.round((heat / totalThermal) * 100);
          const coolSharePct = 100 - heatSharePct;
          const netHeat = heat - cool;
          const pue = gameState.room.pue;
          const pueHeatPenaltyPct = Math.max(
            0,
            Math.round(((pue - POWER_CONFIG.pueMin) / POWER_CONFIG.pueMin) * 100),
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
                  <span className="hud-temp-stat-label">Pasillo Frío</span>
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
            </section>
          );
        })() : null}

        {gameState.status === 'game_over' ? (
          <div className="hud-alert-banner" role="alert">
            <span>
              Partida terminada ({gameState.gameOverReason ?? 'incidente crítico'}).
            </span>
            <button
              type="button"
              className="hud-btn hud-btn-active"
              onClick={onReset}
            >
              Reiniciar
            </button>
          </div>
        ) : isBreakerTripped ? (
          <div
            className="hud-alert-banner hud-breaker-alert"
            role="alert"
            aria-live="assertive"
          >
            <span className="hud-breaker-alert-text">
              <strong>🚨 ¡APAGÓN! Plomos saltados</strong>
              {gameState.room.gridOutageRemainingTicks > 0
                ? ` · Micro-corte (${gameState.room.gridOutageRemainingTicks}t)`
                : ''}
            </span>
            <button
              type="button"
              className="hud-btn hud-btn-breaker"
              onClick={() => onDispatch({ type: 'RESET_BREAKER' })}
            >
              ⚡ Rearmar Cuadro
            </button>
          </div>
        ) : activeIncident ? (
          <div className="hud-alert-banner" role="alert">
            <span className="hud-alert-text">
              <strong>{blindAlertLabel}</strong>
              {gameState.activeIncidents.length > 1
                ? ` (+${gameState.activeIncidents.length - 1})`
                : ''}
            </span>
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
        ) : null}

        {gameState.status !== 'game_over' && doorDeliveries.length > 0 ? (
          <div className="hud-door-alert" role="status" aria-live="polite">
            <span className="hud-door-alert-text">
              <span aria-hidden="true">📦</span>
              <span>
                {doorDeliveries.length === 1
                  ? `1 caja en puerta (${HARDWARE_BY_ID[doorDeliveries[0].hardwareId].name})`
                  : `${doorDeliveries.length} cajas esperando en puerta`}
              </span>
            </span>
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
              {engineerBusy ? engineerBusyLabel : 'Instalar 🔧'}
            </button>
          </div>
        ) : null}
      </div>

      <div className="hud-bottom-stack">
        {debugSession === null && !newsOpen && newsToast !== null ? (
          <button
            type="button"
            className="hud-news-toast"
            role="status"
            aria-live="polite"
            aria-label={`Nueva edición: ${newsToast.headline}. Toca para abrir El Diario del Silicio`}
            onClick={() => {
              setNewsToast(null);
              setNewsOpen(true);
            }}
          >
            <span className="hud-news-toast-icon" aria-hidden="true">
              📰
            </span>
            <span className="hud-news-toast-headline">{newsToast.headline}</span>
            <span
              className={`hud-news-toast-delta hud-news-toast-delta-${newsToast.elecTone}`}
            >
              ⚡ {newsToast.elecPercent}
            </span>
          </button>
        ) : null}

        {debugSession === null && gameState.engineer.activeTask ? (
          <div className="hud-feedback-toast" role="status">
            Tarea: {gameState.engineer.activeTask.label} (
            {gameState.engineer.activeTask.remainingTicks}t)
          </div>
        ) : debugSession === null &&
          gameState.lastActionResult &&
          !gameState.lastActionResult.accepted ? (
          <div className="hud-feedback-toast" role="status">
            {gameState.lastActionResult.reason ?? 'Acción no disponible'}
          </div>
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
          />
        ) : openTab === 'power' ? (
          <PowerPanelSheet
            gameState={gameState}
            onClose={() => setOpenTab(null)}
            onOpenShop={() => setOpenTab('shop')}
            onOpenNews={() => {
              setNewsToast(null);
              setNewsOpen(true);
            }}
            onDispatch={onDispatch}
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
            id={openTab === 'traffic' ? 'traffic-monitor-sheet' : undefined}
            className={`hud-drawer ${openTab === 'traffic' ? 'hud-traffic-sheet' : ''}`}
            aria-label={
              openTab === 'traffic' ? 'Monitor de Tráfico' : 'Panel operativo'
            }
          >
            {openTab === 'traffic' ? (
              <div className="hud-sheet-handle" aria-hidden="true" />
            ) : null}
            <div className="hud-drawer-header">
              <h2 className="hud-drawer-title">
                {openTab === 'traffic'
                  ? 'Monitor de Tráfico'
                  : openTab === 'shop'
                    ? `Tienda Era 1 (${gameState.room.usedRackUnits}/${gameState.room.maxRackUnits}U · ⚡ ${Math.round(gameState.totalPowerWatts)}/${gameState.maxPowerWatts}W)`
                    : openTab === 'tech'
                      ? `I+D Era 1 (${gameState.research.completedTechIds.length}/${ERA1_TECH_TREE.length})`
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

            {openTab === 'traffic' ? (
              <div className="hud-list">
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
                                trafficEnteringCpdRps / totalEdgeCapacityRps >=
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
                        -{(incomingDemandRps - trafficEnteringCpdRps).toFixed(1)}{' '}
                        RPS saturados en Edge
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="hud-card">
                  <div className="hud-card-meta">
                    <div className="hud-traffic-stage-row">
                      <span className="hud-card-title">Cómputo (Racks)</span>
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
                                    (servedRps / totalComputeCapacityRps) * 100,
                                  ),
                                )
                              : 100
                          }%`,
                        }}
                      />
                    </div>
                    {trafficEnteringCpdRps > totalComputeCapacityRps ? (
                      <span className="hud-badge hud-badge-err">
                        -{(trafficEnteringCpdRps - servedRps).toFixed(1)} RPS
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
                      {bottleneck === 'edge' ? 'Escalar Edge' : 'Escalar Racks'}
                    </button>
                  ) : null}
                </div>
              </div>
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

              return (
              <div className="hud-list">
                {hasHwPriceShift ? (
                  <button
                    type="button"
                    className={`hud-shop-market-banner hud-shop-market-${newsHw.tone}`}
                    aria-label={`Noticia de mercado hardware: ${newsHw.percentText} (${newsHw.multiplierText}). Abrir periódico`}
                    onClick={() => {
                      setNewsToast(null);
                      setNewsOpen(true);
                    }}
                  >
                    <div className="hud-shop-market-head">
                      <span className="hud-shop-market-title">
                        📰 Mercado Hardware: {newsHw.percentText} ({newsHw.multiplierText})
                      </span>
                      <span className="hud-shop-market-cta">Ver prensa →</span>
                    </div>
                    <span className="hud-shop-market-sub">
                      {gameState.activeWorldEvent.headline} ·{' '}
                      {gameState.activeWorldEvent.remainingTicks}t
                    </span>
                  </button>
                ) : null}

                {gameState.pendingDeliveries.length > 0 ? (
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

                <h3 className="hud-section-title">
                  Armarios (5U · 1U ToR + 4U Equipos)
                </h3>
                {ERA1_RACK_CABINETS.map((cabinet) => {
                  const effectiveCost = getEffectiveHardwarePrice(
                    cabinet.purchaseCost,
                    gameState.activeWorldEvent,
                  );
                  const canAfford = gameState.money >= effectiveCost;
                  const atMaxCabinets =
                    gameState.racks.length >= cabinet.maxCabinetsInRoom;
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
                            {gameState.racks.length}/{cabinet.maxCabinetsInRoom}{' '}
                            en sala
                          </span>
                          {renderPriceBadge(cabinet.purchaseCost, effectiveCost)}
                        </div>
                        <span className="hud-card-sub">
                          1U superior exclusiva para Switch ToR + 4U inferiores
                          para servidores o SAI 2U · Mant. $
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
                            Comprar Armario 5U (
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
                            Requiere I+D: {TECH_BY_ID[item.requiredTechId].name}
                          </span>
                        ) : perimeterAtCap ? (
                          <span className="hud-badge hud-badge-warn">
                            Límite de Firewalls perimetrales alcanzado
                          </span>
                        ) : needsTorSlot ? (
                          <span className="hud-badge hud-badge-warn">
                            Sin bahía ToR libre: compra un Armario 5U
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

                <h3 className="hud-section-title">
                  Servidores (1U / 2U · Bahías Inferiores)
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
                  const nominalRps =
                    item.specs.kind === 'compute' ? item.specs.nominalRps : 0;
                  const rpsPerWatt =
                    item.powerDrawWatts > 0
                      ? nominalRps / item.powerDrawWatts
                      : 0;
                  const is2uEnterprise = item.id === 'hw_rack_2u_ent';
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
                          {is2uEnterprise ? (
                            <span className="hud-badge hud-badge-eff">
                              ★ -33% luz/RPS
                            </span>
                          ) : null}
                          {renderPriceBadge(item.purchaseCost, effectiveCost)}
                        </div>
                        <span className="hud-card-sub">
                          Coste{' '}
                          {hasHwPriceShift && effectiveCost !== item.purchaseCost ? (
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
                            Requiere I+D: {TECH_BY_ID[item.requiredTechId].name}
                          </span>
                        ) : needsRackSpace ? (
                          <span className="hud-badge hud-badge-warn">
                            Sin huecos en 4U inf.: compra Armario 5U o retira SAI
                            2U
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
                          disabled={!canAfford || needsRackSpace}
                          onClick={() =>
                            onDispatch({
                              type: 'BUY_SERVER',
                              hardwareId: item.id,
                            })
                          }
                        >
                          {needsRackSpace ? (
                            'Sin huecos 4U inf.'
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
                        {floorUpsOccupiedCount}/
                        {POWER_ZONE_CONFIG.maxFloorUpsUnits} puestos suelo (0U)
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
                    floorUpsOccupiedCount >= POWER_ZONE_CONFIG.maxFloorUpsUnits;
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
                            : 'Fase inicial: se monta dentro de las 4U inferiores de un armario (ocupa 2U).'}
                        </span>
                        {!isUnlocked ? (
                          <span className="hud-badge hud-badge-warn">
                            🔒 Desbloquea primero la mejora Zona de Energía
                          </span>
                        ) : powerZoneFull ? (
                          <span className="hud-badge hud-badge-warn">
                            Zona de Energía llena (
                            {POWER_ZONE_CONFIG.maxFloorUpsUnits} máx.)
                          </span>
                        ) : needsRackSpace ? (
                          <span className="hud-badge hud-badge-warn">
                            Sin 2U libres en bahías inf.: compra Armario 5U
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
                      (d) => HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
                    ).length;
                  const coolingAtCap =
                    totalCoolingSlotsUsed >= THERMAL_CONFIG.coolingRoomMaxSlots;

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
                            Huecos murales llenos ({THERMAL_CONFIG.coolingRoomMaxSlots}/{THERMAL_CONFIG.coolingRoomMaxSlots}) · Mejora desde el A/C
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

                <div className="hud-card-sub">
                  Ciclo de facturación: {SIMULATION_CONFIG.billingCycleTicks}{' '}
                  ticks · Rep: {Math.round(gameState.sla.reputation)}/100
                </div>
              </div>
              );
            })() : null}

            {openTab === 'tech' ? (
              <div className="hud-list">
                {gameState.research.activeResearch ? (
                  <div className="hud-card">
                    <div className="hud-card-meta">
                      <span className="hud-card-title">
                        Investigando:{' '}
                        {TECH_BY_ID[gameState.research.activeResearch.techId].name}
                      </span>
                      <span className="hud-card-sub">
                        Restan {gameState.research.activeResearch.remainingTicks}{' '}
                        / {gameState.research.activeResearch.totalTicks} ticks
                      </span>
                    </div>
                  </div>
                ) : null}

                {ERA1_TECH_TREE.map((tech) => {
                  const completed =
                    gameState.research.completedTechIds.includes(tech.id);
                  const isResearching =
                    gameState.research.activeResearch?.techId === tech.id;
                  const prereqsMet = tech.prerequisites.every((req) =>
                    gameState.research.completedTechIds.includes(req),
                  );
                  const canStart =
                    !completed &&
                    !isResearching &&
                    gameState.research.activeResearch === null &&
                    prereqsMet &&
                    gameState.money >= tech.moneyCost;

                  return (
                    <div key={tech.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">{tech.name}</span>
                        <div className="hud-badge-row">
                          <span className="hud-badge">
                            Tier {String(tech.tier)}
                          </span>
                          <span className="hud-badge">${tech.moneyCost}</span>
                          <span className="hud-badge">{tech.researchTicks}t</span>
                          {completed ? (
                            <span className="hud-badge hud-badge-eff">
                              Completado
                            </span>
                          ) : null}
                        </div>
                        <span className="hud-card-sub">{tech.description}</span>
                        {!completed && !prereqsMet ? (
                          <span className="hud-badge hud-badge-warn">
                            Requiere:{' '}
                            {tech.prerequisites
                              .map((id) => TECH_BY_ID[id].name)
                              .join(' + ')}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className={`hud-btn ${canStart ? 'hud-btn-active' : ''}`}
                        disabled={!canStart}
                        onClick={() =>
                          onDispatch({
                            type: 'START_RESEARCH',
                            techId: tech.id,
                          })
                        }
                      >
                        {completed
                          ? 'Listo'
                          : isResearching
                            ? `${gameState.research.activeResearch?.remainingTicks ?? 0}t`
                            : `Investigar $${tech.moneyCost}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {openTab === 'logs' ? (
              <div className="hud-log-list">
                {recentLogs.map((entry) => (
                  <div key={entry.id} className="hud-log-item">
                    [T:{String(entry.tick).padStart(4, '0')}] [{entry.level}]{' '}
                    {entry.source}: {entry.message}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {debugSession === null ? (
          <nav className="hud-dock" aria-label="Acciones rápidas">
            <button
              type="button"
              className={`hud-btn hud-dock-btn ${openTab === 'node' ? 'hud-btn-active' : ''}`}
              onClick={() => toggleTab('node')}
            >
              Nodo
            </button>
            <button
              type="button"
              className={`hud-btn hud-dock-btn ${openTab === 'shop' ? 'hud-btn-active' : ''}`}
              onClick={() => toggleTab('shop')}
            >
              Tienda
            </button>
            <button
              type="button"
              className={`hud-btn hud-dock-btn ${openTab === 'tech' ? 'hud-btn-active' : ''}`}
              onClick={() => toggleTab('tech')}
            >
              {gameState.research.activeResearch
                ? `I+D (${gameState.research.activeResearch.remainingTicks}t)`
                : 'I+D'}
            </button>
            <button
              type="button"
              className={`hud-btn hud-dock-btn ${openTab === 'logs' ? 'hud-btn-active' : ''}`}
              onClick={() => toggleTab('logs')}
            >
              Logs ({gameState.logs.length})
            </button>
            <button
              type="button"
              className="hud-btn hud-dock-btn"
              disabled={gameState.engineer.microBreakCooldownRemaining > 0}
              onClick={() => onDispatch({ type: 'TAKE_MICRO_BREAK' })}
            >
              {gameState.engineer.microBreakCooldownRemaining > 0
                ? `Café (${gameState.engineer.microBreakCooldownRemaining}t)`
                : 'Café'}
            </button>
          </nav>
        ) : null}
      </div>

      <ProfileSheet
        isOpen={profileOpen}
        authUser={authUser}
        syncStatus={syncStatus}
        lastCloudSaveAt={lastCloudSaveAt}
        currentTick={gameState.tick}
        onClose={() => setProfileOpen(false)}
        onSignOut={onSignOut}
        onManualSave={onManualSave}
        onReset={() => {
          setDebugSession(null);
          setNewsOpen(false);
          setNewsToast(null);
          onReset();
        }}
      />

      {newsOpen ? (
        <WorldNewsModal
          gameState={gameState}
          onClose={() => setNewsOpen(false)}
        />
      ) : null}
    </div>
  );
}
