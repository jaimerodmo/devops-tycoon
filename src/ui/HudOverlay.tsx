import { useState } from 'react';
import {
  ERA1_HARDWARE,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  SIMULATION_CONFIG,
} from '../data/index.ts';
import type { GameAction, GameState, SimulationSpeed } from '../engine/index.ts';
import './hud.css';

interface HudOverlayProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly onSelectHardware: (id: string | null) => void;
  readonly onDispatch: (action: GameAction) => void;
  readonly onReset: () => void;
}

type DrawerTab = 'node' | 'shop' | 'logs' | null;

const SPEED_OPTIONS: readonly { readonly speed: SimulationSpeed; readonly label: string }[] = [
  { speed: 0, label: '||' },
  { speed: 1, label: '1x' },
  { speed: 2, label: '2x' },
  { speed: 4, label: '4x' },
];

export function HudOverlay({
  gameState,
  selectedHardwareId,
  onSelectHardware,
  onDispatch,
  onReset,
}: HudOverlayProps) {
  const [openTab, setOpenTab] = useState<DrawerTab>(null);

  const selectedUnit =
    gameState.hardware.find((h) => h.id === selectedHardwareId) ??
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

  const netDelta = gameState.economy.lastTickNetIncome;
  const moneyClass =
    gameState.money < 0 ? 'hud-val-err' : netDelta >= 0 ? 'hud-val-ok' : 'hud-val-warn';

  const burnoutClass =
    gameState.engineer.burnout >= 80
      ? 'hud-val-err'
      : gameState.engineer.burnout >= 50
        ? 'hud-val-warn'
        : 'hud-val-ok';

  const toggleTab = (tab: Exclude<DrawerTab, null>): void => {
    setOpenTab((current) => (current === tab ? null : tab));
  };

  const shopItems = ERA1_HARDWARE.filter(
    (item) =>
      item.requiredTechId === null ||
      gameState.research.completedTechIds.includes(item.requiredTechId),
  );

  const recentLogs = gameState.logs.slice(-14).reverse();

  return (
    <div className="hud-root" aria-label="HUD de telemetría y controles">
      <div>
        <header className="hud-top">
          <div className="hud-metrics">
            <span className="hud-pill hud-pill-era">
              Era 1 · Bare Metal · T:{String(gameState.tick).padStart(4, '0')}
            </span>

            <span className="hud-pill">
              <span className="hud-pill-label">$</span>
              <span className={`hud-pill-value ${moneyClass}`}>
                {Math.round(gameState.money).toLocaleString('en-US')}
              </span>
            </span>

            <span className="hud-pill">
              <span className="hud-pill-label">SLA</span>
              <span className={`hud-pill-value ${slaClass}`}>
                {slaPct.toFixed(1)}%
              </span>
            </span>

            <span className="hud-pill">
              <span className="hud-pill-label">RPS</span>
              <span className="hud-pill-value">
                {gameState.traffic.servedRps.toFixed(0)}/
                {gameState.traffic.effectiveComputeRps.toFixed(0)}
              </span>
            </span>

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

        {openTab !== null ? (
          <section className="hud-drawer" aria-label="Panel operativo">
            <div className="hud-drawer-header">
              <h2 className="hud-drawer-title">
                {openTab === 'node'
                  ? 'Inspector de Hardware'
                  : openTab === 'shop'
                    ? `Tienda Era 1 (${gameState.room.usedRackUnits}/${gameState.room.maxRackUnits}U · ${Math.round(gameState.room.currentPowerWatts)}/${gameState.room.maxPowerWatts}W)`
                    : 'Consola Syslog'}
              </h2>
              <button
                type="button"
                className="hud-btn"
                onClick={() => setOpenTab(null)}
              >
                Cerrar
              </button>
            </div>

            {openTab === 'node' && selectedUnit ? (
              <div className="hud-list">
                <div className="hud-card">
                  <div className="hud-card-meta">
                    <span className="hud-card-title">
                      {selectedUnit.hostname} ·{' '}
                      {HARDWARE_BY_ID[selectedUnit.hardwareId].name}
                    </span>
                    <span className="hud-card-sub">
                      Estado: {selectedUnit.status} · RPS:{' '}
                      {selectedUnit.servedRps.toFixed(1)}/
                      {selectedUnit.effectiveRps.toFixed(1)} · RAM:{' '}
                      {Math.round(selectedUnit.ramUsedRatio * 100)}% · Disco:{' '}
                      {Math.round(selectedUnit.diskUsedRatio * 100)}%
                      {selectedUnit.maintenanceBoostRemainingTicks > 0
                        ? ` · Boost ${selectedUnit.maintenanceBoostRemainingTicks}t`
                        : ''}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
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
                        className="hud-btn hud-btn-active"
                        disabled={
                          selectedUnit.maintenanceCooldownRemaining > 0 &&
                          !gameState.activeIncidents.some(
                            (inc) =>
                              inc.targetHardwareId === selectedUnit.id ||
                              (selectedUnit.category === 'cooling' &&
                                inc.incidentId === 'inc_overheating') ||
                              (selectedUnit.category === 'network' &&
                                inc.incidentId === 'inc_traffic_spike'),
                          )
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
                        {selectedUnit.maintenanceCooldownRemaining > 0
                          ? `Mantenimiento (${selectedUnit.maintenanceCooldownRemaining}t)`
                          : selectedUnit.category === 'cooling'
                            ? 'Limpiar Filtros'
                            : selectedUnit.category === 'network'
                              ? 'Purgar Caché'
                              : selectedUnit.category === 'power'
                                ? 'Test UPS'
                                : 'Mantener'}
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
                          Purgar Logs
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
                  </div>
                </div>

                {gameState.hardware.length > 1 ? (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {gameState.hardware.map((unit) => (
                      <button
                        key={unit.id}
                        type="button"
                        className={`hud-btn ${unit.id === selectedUnit.id ? 'hud-btn-active' : ''}`}
                        onClick={() => onSelectHardware(unit.id)}
                      >
                        {unit.hostname}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {openTab === 'shop' ? (
              <div className="hud-list">
                {shopItems.map((item) => {
                  const canAfford = gameState.money >= item.purchaseCost;
                  return (
                    <div key={item.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">{item.name}</span>
                        <span className="hud-card-sub">
                          ${item.purchaseCost} · {item.rackUnits}U ·{' '}
                          {item.powerDrawWatts}W · Entrega {item.deliveryTicks}t
                        </span>
                      </div>
                      <button
                        type="button"
                        className="hud-btn hud-btn-active"
                        disabled={!canAfford}
                        onClick={() =>
                          onDispatch({
                            type: 'BUY_HARDWARE',
                            hardwareId: item.id,
                          })
                        }
                      >
                        Pedir ${item.purchaseCost}
                      </button>
                    </div>
                  );
                })}
                <div className="hud-card-sub">
                  Ciclo de facturación: {SIMULATION_CONFIG.billingCycleTicks} ticks ·
                  Rep: {Math.round(gameState.sla.reputation)}/100
                </div>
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
