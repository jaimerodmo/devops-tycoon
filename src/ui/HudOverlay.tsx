import { useEffect, useState } from 'react';
import {
  ECONOMY_CONFIG,
  ERA1_HARDWARE,
  ERA1_RACK_CABINETS,
  ERA1_TECH_TREE,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  SIMULATION_CONFIG,
  TECH_BY_ID,
} from '../data/index.ts';
import type {
  GameAction,
  GameState,
  SimulationSpeed,
} from '../engine/index.ts';
import {
  estimateUnitDisplayWatts,
  RackFrontView,
} from './RackFrontView.tsx';
import './hud.css';

interface HudOverlayProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly rackInspectNonce?: number;
  readonly onSelectHardware: (id: string | null) => void;
  readonly onSelectRack: (rackId: string | null) => void;
  readonly onRackFocusChange?: (rackId: string | null) => void;
  readonly onDispatch: (action: GameAction) => void;
  readonly onReset: () => void;
}

type DrawerTab = 'node' | 'shop' | 'tech' | 'logs' | 'traffic' | null;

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
  rackInspectNonce = 0,
  onSelectRack,
  onRackFocusChange,
  onDispatch,
  onReset,
}: HudOverlayProps) {
  const [openTab, setOpenTab] = useState<DrawerTab>(null);
  const [confirmRetireUnitId, setConfirmRetireUnitId] = useState<string | null>(
    null,
  );

  // Automatically open the 5U Rack Front View when the user taps a 5U cabinet on the canvas
  useEffect(() => {
    if (rackInspectNonce > 0 && selectedRackId !== null) {
      setOpenTab('node');
    }
  }, [rackInspectNonce, selectedRackId]);

  const selectedRackIndex =
    selectedRackId !== null
      ? gameState.racks.findIndex((r) => r.id === selectedRackId)
      : -1;
  const selectedRack =
    selectedRackIndex >= 0 ? gameState.racks[selectedRackIndex] : null;

  // Keep canvas smooth camera zoom synchronized with whether the 5U Rack Front View is visible
  const activeFocusedRackId =
    openTab === 'node' && selectedRack !== null ? selectedRack.id : null;
  useEffect(() => {
    onRackFocusChange?.(activeFocusedRackId);
  }, [activeFocusedRackId, onRackFocusChange]);

  // Reset 2-tap retire confirmation when changing unit or closing inspector
  useEffect(() => {
    setConfirmRetireUnitId(null);
  }, [selectedHardwareId, openTab]);

  useEffect(() => {
    if (confirmRetireUnitId === null) return;
    const timer = window.setTimeout(() => setConfirmRetireUnitId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmRetireUnitId]);

  const selectedUnit =
    gameState.hardware.find((h) => h.id === selectedHardwareId) ??
    gameState.hardware.find((h) => h.rackId === null) ??
    gameState.hardware[0] ??
    null;

  const activeIncident = gameState.activeIncidents[0] ?? null;
  const activeIncidentDef = activeIncident
    ? INCIDENTS_BY_ID[activeIncident.incidentId]
    : null;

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
  const powerState: 'ok' | 'warn' | 'err' =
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

            <span
              className={`hud-pill hud-pill-power ${
                powerState === 'err'
                  ? 'hud-pill-power-err'
                  : powerState === 'warn'
                    ? 'hud-pill-power-warn'
                    : ''
              }`}
              aria-label="Consumo eléctrico actual, límite en vatios y coste por tick"
            >
              <span className="hud-pill-label">⚡</span>
              <span className={`hud-pill-value ${powerClass}`}>
                {Math.round(gameState.totalPowerWatts)}W /{' '}
                {Math.round(gameState.maxPowerWatts)}W
              </span>
              <span className="hud-power-bar" aria-hidden="true">
                <span
                  className={`hud-power-fill hud-power-fill-${powerState}`}
                  style={{ width: `${powerPct}%` }}
                />
              </span>
              <span className="hud-pill-label">
                -${gameState.energyCostPerTick.toFixed(2)}/t
              </span>
            </span>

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

            <span className="hud-pill">
              <span className="hud-pill-label">TEMP</span>
              <span className={`hud-pill-value ${tempClass}`}>
                {gameState.room.temperatureC.toFixed(1)}°C
              </span>
            </span>

            <span className="hud-pill">
              <span className="hud-pill-label">STRESS</span>
              <span className={`hud-pill-value ${burnoutClass}`}>
                {Math.round(gameState.engineer.burnout)}%
              </span>
            </span>
          </div>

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
        </header>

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
        ) : activeIncident && activeIncidentDef ? (
          <div className="hud-alert-banner" role="alert">
            <span>
              <strong>⚠ {activeIncidentDef.name}</strong> (
              {gameState.activeIncidents.length} activo
              {gameState.activeIncidents.length > 1 ? 's' : ''})
            </span>
            <button
              type="button"
              className="hud-btn hud-btn-danger"
              onClick={() =>
                onDispatch({
                  type: 'RESOLVE_INCIDENT',
                  incidentInstanceId: activeIncident.id,
                })
              }
            >
              Resolver
            </button>
          </div>
        ) : null}
      </div>

      <div className="hud-bottom-stack">
        {gameState.engineer.activeTask ? (
          <div className="hud-feedback-toast" role="status">
            Tarea: {gameState.engineer.activeTask.label} (
            {gameState.engineer.activeTask.remainingTicks}t)
          </div>
        ) : gameState.lastActionResult && !gameState.lastActionResult.accepted ? (
          <div className="hud-feedback-toast" role="status">
            {gameState.lastActionResult.reason ?? 'Acción no disponible'}
          </div>
        ) : null}

        {openTab === 'node' && selectedRack !== null ? (
          <RackFrontView
            gameState={gameState}
            rack={selectedRack}
            rackIndex={selectedRackIndex}
            onSelectRack={(rackId) => onSelectRack(rackId)}
            onClose={() => setOpenTab(null)}
            onOpenTech={() => setOpenTab('tech')}
            onDispatch={onDispatch}
          />
        ) : openTab !== null ? (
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
                  : openTab === 'node'
                    ? selectedUnit
                      ? `${selectedUnit.hostname} · ${HARDWARE_BY_ID[selectedUnit.hardwareId].name}`
                      : 'Inspector de Hardware'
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

            {openTab === 'node' && selectedUnit ? (
              (() => {
                const unitSpec = HARDWARE_BY_ID[selectedUnit.hardwareId];
                const unitWatts = estimateUnitDisplayWatts(selectedUnit);
                const unitRefund = Math.round(
                  unitSpec.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
                );
                const hasRelevantIncident = gameState.activeIncidents.some(
                  (inc) =>
                    inc.targetHardwareId === selectedUnit.id ||
                    (selectedUnit.category === 'cooling' &&
                      inc.incidentId === 'inc_overheating') ||
                    (selectedUnit.category === 'network' &&
                      inc.incidentId === 'inc_traffic_spike'),
                );
                const isBusy =
                  gameState.engineer.activeTask?.targetHardwareId ===
                    selectedUnit.id || selectedUnit.status === 'INSTALLING';
                const isRetireArmed = confirmRetireUnitId === selectedUnit.id;
                const roundedServedRps = Math.round(selectedUnit.servedRps);
                const roundedEffectiveRps = Math.round(
                  selectedUnit.effectiveRps > 0
                    ? selectedUnit.effectiveRps
                    : unitSpec.specs.kind === 'network'
                      ? unitSpec.specs.maxRps
                      : unitSpec.specs.kind === 'compute'
                        ? unitSpec.specs.nominalRps
                        : 0,
                );

                return (
                  <div className="hud-list">
                    <div className="hud-card">
                      <div className="hud-card-meta">
                        <div className="hud-badge-row">
                          <span className="hud-badge">
                            {selectedUnit.status}
                          </span>
                          <span className="hud-badge">⚡ {unitWatts}W</span>
                          {selectedUnit.category === 'network' ||
                          selectedUnit.category === 'compute' ? (
                            <span className="hud-badge hud-badge-u">
                              {roundedServedRps}/{roundedEffectiveRps} RPS
                            </span>
                          ) : null}
                          {selectedUnit.category === 'compute' ? (
                            <>
                              <span className="hud-badge">
                                RAM {Math.round(selectedUnit.ramUsedRatio * 100)}%
                              </span>
                              <span className="hud-badge">
                                Disco{' '}
                                {Math.round(selectedUnit.diskUsedRatio * 100)}%
                              </span>
                            </>
                          ) : null}
                          {selectedUnit.category === 'cooling' ? (
                            <span className="hud-badge hud-badge-u">
                              Frío -{unitSpec.coolingCapacityUnits}u
                            </span>
                          ) : null}
                          {selectedUnit.category === 'power' &&
                          unitSpec.specs.kind === 'power' ? (
                            <span className="hud-badge hud-badge-ups">
                              Respaldo {unitSpec.specs.backupCapacityWatts}W
                            </span>
                          ) : null}
                          {selectedUnit.maintenanceBoostRemainingTicks > 0 ? (
                            <span className="hud-badge hud-badge-ok">
                              Boost {selectedUnit.maintenanceBoostRemainingTicks}t
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div
                        style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}
                      >
                        {selectedUnit.rackId !== null ? (
                          <button
                            type="button"
                            className="hud-btn"
                            onClick={() => onSelectRack(selectedUnit.rackId)}
                          >
                            Ver Armario
                          </button>
                        ) : null}
                        {selectedUnit.status === 'AWAITING_INSTALL' ? (
                          <button
                            type="button"
                            className="hud-btn hud-btn-active"
                            onClick={() =>
                              onDispatch({
                                type: 'INSTALL_HARDWARE',
                                instanceId: selectedUnit.id,
                              })
                            }
                          >
                            Instalar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`hud-btn ${
                              hasRelevantIncident
                                ? 'hud-btn-danger'
                                : 'hud-btn-active'
                            }`}
                            disabled={
                              selectedUnit.maintenanceCooldownRemaining > 0 &&
                              !hasRelevantIncident
                            }
                            onClick={() =>
                              onDispatch({
                                type: 'SMART_MAINTAIN',
                                target: {
                                  kind: 'hardware',
                                  instanceId: selectedUnit.id,
                                },
                              })
                            }
                          >
                            {hasRelevantIncident
                              ? '🔧 Reparar'
                              : selectedUnit.maintenanceCooldownRemaining > 0
                                ? `🔧 ${selectedUnit.maintenanceCooldownRemaining}t`
                                : selectedUnit.category === 'cooling'
                                  ? '🔧 Filtros'
                                  : selectedUnit.category === 'network'
                                    ? '🔧 Caché'
                                    : selectedUnit.category === 'power'
                                      ? '🔧 Test SAI'
                                      : '🔧 Mantener'}
                          </button>
                        )}
                        {selectedUnit.category === 'compute' ? (
                          <>
                            <button
                              type="button"
                              className="hud-btn"
                              onClick={() =>
                                onDispatch({
                                  type: 'CLEAN_LOGS',
                                  instanceId: selectedUnit.id,
                                })
                              }
                            >
                              Logs
                            </button>
                            <button
                              type="button"
                              className="hud-btn"
                              onClick={() =>
                                onDispatch({
                                  type: 'REBOOT_SERVER',
                                  instanceId: selectedUnit.id,
                                })
                              }
                            >
                              Reiniciar
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={() =>
                            onDispatch({
                              type: 'TOGGLE_HARDWARE_POWER',
                              instanceId: selectedUnit.id,
                            })
                          }
                        >
                          {selectedUnit.status === 'OFFLINE_MANUAL'
                            ? 'Encender'
                            : 'Apagar'}
                        </button>
                        <button
                          type="button"
                          className={`hud-btn ${isRetireArmed ? 'hud-btn-danger' : ''}`}
                          disabled={isBusy}
                          aria-label={
                            isRetireArmed
                              ? `Confirmar retirar ${selectedUnit.hostname} (+$${unitRefund})`
                              : `Retirar ${selectedUnit.hostname}`
                          }
                          onClick={() => {
                            if (isRetireArmed) {
                              setConfirmRetireUnitId(null);
                              onDispatch({
                                type: 'SELL_HARDWARE',
                                instanceId: selectedUnit.id,
                              });
                            } else {
                              setConfirmRetireUnitId(selectedUnit.id);
                            }
                          }}
                        >
                          {isRetireArmed ? `✓ +$${unitRefund}` : '🗑'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : null}

            {openTab === 'shop' ? (
              <div className="hud-list">
                <h3 className="hud-section-title">
                  Armarios (5U · 1U ToR + 4U Equipos)
                </h3>
                {ERA1_RACK_CABINETS.map((cabinet) => {
                  const canAfford = gameState.money >= cabinet.purchaseCost;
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
                        {atMaxCabinets
                          ? 'Sala llena'
                          : `Comprar Armario 5U ($${cabinet.purchaseCost})`}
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
                  const canAfford = gameState.money >= item.purchaseCost;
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
                          {perimeterAtCap
                            ? 'Máx. entrada'
                            : needsTorSlot
                              ? 'Sin bahía ToR'
                              : `Pedir $${item.purchaseCost}`}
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
                  const canAfford = gameState.money >= item.purchaseCost;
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
                        </div>
                        <span className="hud-card-sub">
                          Coste ${item.purchaseCost} · Entrega{' '}
                          {item.deliveryTicks}t · Mant. $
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
                          {needsRackSpace
                            ? 'Sin huecos 4U inf.'
                            : `Comprar ${sizeLabel} ($${item.purchaseCost})`}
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
                  const canAfford = gameState.money >= item.purchaseCost;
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
                        {!isUnlocked
                          ? 'Bloqueado'
                          : powerZoneFull
                            ? 'Zona llena'
                            : needsRackSpace
                              ? 'Sin 2U libres'
                              : `Pedir $${item.purchaseCost}`}
                      </button>
                    </div>
                  );
                })}

                <h3 className="hud-section-title">Climatización (Pared 0U)</h3>
                {coolingShopItems.map((item) => {
                  const canAfford = gameState.money >= item.purchaseCost;
                  const coolingAtCap =
                    item.specs.kind === 'cooling' &&
                    gameState.hardware.filter((u) => u.hardwareId === item.id)
                      .length +
                      gameState.pendingDeliveries.filter(
                        (d) => d.hardwareId === item.id,
                      ).length >=
                      item.specs.maxUnitsInRoom;

                  return (
                    <div key={item.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">{item.name}</span>
                        <div className="hud-badge-row">
                          <span className="hud-badge hud-badge-u">
                            Pared (0U)
                          </span>
                          <span className="hud-badge">
                            ⚡ {item.idlePowerDrawWatts}-{item.powerDrawWatts}W
                          </span>
                          <span className="hud-badge">
                            Entrega {item.deliveryTicks}t
                          </span>
                        </div>
                        {coolingAtCap ? (
                          <span className="hud-badge hud-badge-warn">
                            Límite de unidades murales alcanzado
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="hud-btn hud-btn-active"
                        disabled={!canAfford || coolingAtCap}
                        onClick={() =>
                          onDispatch({
                            type: 'BUY_HARDWARE',
                            hardwareId: item.id,
                          })
                        }
                      >
                        {coolingAtCap
                          ? 'Máx. pared'
                          : `Pedir $${item.purchaseCost}`}
                      </button>
                    </div>
                  );
                })}

                <div className="hud-card-sub">
                  Ciclo de facturación: {SIMULATION_CONFIG.billingCycleTicks}{' '}
                  ticks · Rep: {Math.round(gameState.sla.reputation)}/100
                </div>
              </div>
            ) : null}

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
      </div>
    </div>
  );
}
