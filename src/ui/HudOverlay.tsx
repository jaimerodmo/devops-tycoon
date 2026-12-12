import { useState } from 'react';
import {
  ECONOMY_CONFIG,
  ERA1_HARDWARE,
  ERA1_RACK_CABINETS,
  ERA1_TECH_TREE,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
  SIMULATION_CONFIG,
  TECH_BY_ID,
} from '../data/index.ts';
import type {
  GameAction,
  GameState,
  HardwareInstance,
  SimulationSpeed,
} from '../engine/index.ts';
import './hud.css';

interface HudOverlayProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly onSelectHardware: (id: string | null) => void;
  readonly onSelectRack: (rackId: string | null) => void;
  readonly onDispatch: (action: GameAction) => void;
  readonly onReset: () => void;
}

type DrawerTab = 'node' | 'shop' | 'tech' | 'logs' | null;

const SPEED_OPTIONS: readonly { readonly speed: SimulationSpeed; readonly label: string }[] = [
  { speed: 0, label: '||' },
  { speed: 1, label: '1x' },
  { speed: 2, label: '2x' },
  { speed: 4, label: '4x' },
];

function estimateUnitDisplayWatts(unit: HardwareInstance): number {
  if (
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING' ||
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'REBOOTING' ||
    unit.status === 'THERMAL_SHUTDOWN'
  ) {
    return 0;
  }
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  if (spec.category === 'compute') {
    const load = Math.max(0, Math.min(1, unit.cpuLoadRatio));
    return Math.round(
      spec.idlePowerDrawWatts +
        (spec.powerDrawWatts - spec.idlePowerDrawWatts) * load,
    );
  }
  return Math.round(spec.powerDrawWatts);
}

interface BayVisualItem {
  readonly key: string;
  readonly label: string;
  readonly spanU: number;
  readonly variant: '1u' | '2u' | 'infra' | 'pending' | 'empty';
}

export function HudOverlay({
  gameState,
  selectedHardwareId,
  selectedRackId,
  onSelectHardware,
  onSelectRack,
  onDispatch,
  onReset,
}: HudOverlayProps) {
  const [openTab, setOpenTab] = useState<DrawerTab>(null);

  const selectedRack =
    selectedRackId !== null
      ? (gameState.racks.find((r) => r.id === selectedRackId) ?? null)
      : null;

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

  const powerLoadRatio = gameState.room.powerLoadRatio;
  const powerLoadPct = Math.min(100, Math.max(2, Math.round(powerLoadRatio * 100)));
  const powerClass =
    powerLoadRatio > POWER_CONFIG.overloadThresholdRatio
      ? 'hud-val-err'
      : powerLoadRatio >= POWER_CONFIG.warningLoadRatio
        ? 'hud-val-warn'
        : 'hud-val-ok';
  const powerBarClass =
    powerLoadRatio > POWER_CONFIG.overloadThresholdRatio
      ? 'hud-power-bar-err'
      : powerLoadRatio >= POWER_CONFIG.warningLoadRatio
        ? 'hud-power-bar-warn'
        : 'hud-power-bar-ok';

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

  // Dynamic shop categories directly from src/data/
  const serverShopItems = ERA1_HARDWARE.filter(
    (item) => item.category === 'compute',
  );
  const infraShopItems = ERA1_HARDWARE.filter(
    (item) => item.category !== 'compute',
  );

  const maxFreeUInAnyRack = gameState.racks.reduce(
    (max, r) => Math.max(max, r.freeU),
    0,
  );

  const recentLogs = gameState.logs.slice(-14).reverse();

  // Compute live rack power, mounted units, and visual 4-bay strip when a 4U cabinet is selected
  const selectedRackUnits = selectedRack
    ? gameState.hardware.filter((u) => u.rackId === selectedRack.id)
    : [];
  const selectedRackPending = selectedRack
    ? gameState.pendingDeliveries.filter(
        (d) => d.targetRackId === selectedRack.id,
      )
    : [];
  const selectedRackWatts = selectedRack
    ? RACK_CABINETS_BY_ID[selectedRack.cabinetId].powerDrawWatts +
      selectedRackUnits.reduce(
        (sum, u) => sum + estimateUnitDisplayWatts(u),
        0,
      )
    : 0;

  const selectedRackBayStrip: BayVisualItem[] = [];
  if (selectedRack) {
    let usedCursor = 0;
    for (const unit of selectedRackUnits) {
      const spec = HARDWARE_BY_ID[unit.hardwareId];
      const spanU = Math.max(1, spec.rackUnits);
      const variant: BayVisualItem['variant'] =
        unit.hardwareId === 'hw_rack_2u_ent'
          ? '2u'
          : unit.category === 'compute'
            ? '1u'
            : 'infra';
      const shortLabel =
        unit.hardwareId === 'hw_rack_2u_ent'
          ? '2U Ent'
          : unit.category === 'compute'
            ? '1U Srv'
            : unit.category === 'network'
              ? 'SW 1U'
              : `UPS ${spanU}U`;
      selectedRackBayStrip.push({
        key: unit.id,
        label: shortLabel,
        spanU,
        variant,
      });
      usedCursor += spanU;
    }
    for (const del of selectedRackPending) {
      const spec = HARDWARE_BY_ID[del.hardwareId];
      const spanU = Math.max(1, spec.rackUnits);
      selectedRackBayStrip.push({
        key: del.id,
        label: `${spanU}U (${del.remainingTicks}t)`,
        spanU,
        variant: 'pending',
      });
      usedCursor += spanU;
    }
    for (let u = usedCursor; u < selectedRack.totalU; u++) {
      selectedRackBayStrip.push({
        key: `empty_${u}`,
        label: 'Vacío',
        spanU: 1,
        variant: 'empty',
      });
    }
  }

  const rack1uSpec = HARDWARE_BY_ID.hw_rack_1u;
  const rack2uSpec = HARDWARE_BY_ID.hw_rack_2u_ent;
  const hasEnterpriseTech =
    rack2uSpec.requiredTechId === null ||
    gameState.research.completedTechIds.includes(rack2uSpec.requiredTechId);

  return (
    <div className="hud-root" aria-label="HUD de telemetría y controles">
      <div>
        <header className="hud-top">
          <div className="hud-metrics">
            <span className="hud-pill hud-pill-era">
              Era 1 · T:{String(gameState.tick).padStart(4, '0')}
            </span>

            <span className="hud-pill" aria-label="Presupuesto y balance neto">
              <span className="hud-pill-label">$</span>
              <span className={`hud-pill-value ${moneyClass}`}>
                {Math.round(gameState.money).toLocaleString('en-US')}
              </span>
              <span className="hud-pill-label">
                {netDelta >= 0 ? '+' : ''}
                {netDelta.toFixed(1)}/t
              </span>
            </span>

            <span
              className="hud-pill hud-pill-power"
              aria-label="Potencia eléctrica consumida, límite y gasto por tick"
            >
              <span className="hud-power-row">
                <span className="hud-pill-label">⚡</span>
                <span className={`hud-pill-value ${powerClass}`}>
                  {Math.round(gameState.totalPowerWatts)}/{gameState.maxPowerWatts}W
                </span>
                <span className="hud-pill-label">
                  -${gameState.energyCostPerTick.toFixed(2)}/t
                </span>
              </span>
              <span className="hud-power-bar-track" aria-hidden="true">
                <span
                  className={`hud-power-bar-fill ${powerBarClass}`}
                  style={{ width: `${powerLoadPct}%` }}
                />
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
        ) : gameState.research.activeResearch ? (
          <div className="hud-feedback-toast" role="status">
            I+D: {TECH_BY_ID[gameState.research.activeResearch.techId].name} (
            {gameState.research.activeResearch.remainingTicks}t)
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
                  ? selectedRack
                    ? `Armario ${selectedRack.name}`
                    : 'Inspector de Hardware'
                  : openTab === 'shop'
                    ? `Tienda Era 1 (${gameState.room.usedRackUnits}/${gameState.room.maxRackUnits}U · ⚡ ${Math.round(gameState.totalPowerWatts)}/${gameState.maxPowerWatts}W)`
                    : openTab === 'tech'
                      ? `Árbol Tecnológico Era 1 (${gameState.research.completedTechIds.length}/${ERA1_TECH_TREE.length})`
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

            {openTab === 'node' && selectedRack ? (
              <div className="hud-list">
                <div className="hud-card">
                  <div className="hud-card-meta">
                    <span className="hud-card-title">
                      {selectedRack.name} · {selectedRack.usedU}/
                      {selectedRack.totalU}U ocupados ({selectedRack.freeU}U libres)
                    </span>
                    <span className="hud-card-sub">
                      Consumo del armario: ⚡ {Math.round(selectedRackWatts)}W
                      (PDU 25W + equipos)
                    </span>
                    <div
                      className="hud-bay-strip"
                      aria-label="Ocupación visual de las 4 bahías del armario"
                    >
                      {selectedRackBayStrip.map((bay) => (
                        <span
                          key={bay.key}
                          className={`hud-bay-slot ${
                            bay.variant !== 'empty'
                              ? `hud-bay-slot-${bay.variant}`
                              : ''
                          }`}
                          style={{ gridColumn: `span ${bay.spanU}` }}
                        >
                          {bay.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="hud-btn hud-btn-active"
                      disabled={
                        selectedRack.freeU < rack1uSpec.rackUnits ||
                        gameState.money < rack1uSpec.purchaseCost
                      }
                      onClick={() =>
                        onDispatch({
                          type: 'BUY_SERVER',
                          hardwareId: 'hw_rack_1u',
                          rackId: selectedRack.id,
                        })
                      }
                    >
                      + 1U (${rack1uSpec.purchaseCost})
                    </button>
                    {hasEnterpriseTech ? (
                      <button
                        type="button"
                        className="hud-btn hud-btn-active"
                        disabled={
                          selectedRack.freeU < rack2uSpec.rackUnits ||
                          gameState.money < rack2uSpec.purchaseCost
                        }
                        onClick={() =>
                          onDispatch({
                            type: 'BUY_SERVER',
                            hardwareId: 'hw_rack_2u_ent',
                            rackId: selectedRack.id,
                          })
                        }
                      >
                        + 2U (${rack2uSpec.purchaseCost})
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="hud-btn"
                        onClick={() => setOpenTab('tech')}
                      >
                        Desbloquear 2U
                      </button>
                    )}
                  </div>
                </div>

                {selectedRackUnits.length === 0 &&
                selectedRackPending.length === 0 ? (
                  <div className="hud-card">
                    <span className="hud-card-sub">
                      Armario vacío ({selectedRack.totalU}U disponibles). Pulsa
                      + 1U / + 2U arriba o abre la Tienda para montar servidores.
                    </span>
                  </div>
                ) : null}

                {selectedRackUnits.map((unit) => {
                  const spec = HARDWARE_BY_ID[unit.hardwareId];
                  const unitWatts = estimateUnitDisplayWatts(unit);
                  const salvage = Math.round(
                    spec.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
                  );
                  const hasIncident = gameState.activeIncidents.some(
                    (inc) => inc.targetHardwareId === unit.id,
                  );
                  return (
                    <div key={unit.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">
                          {unit.hostname} · {spec.name}
                        </span>
                        <div className="hud-badge-row">
                          <span className="hud-badge hud-badge-u">
                            {spec.rackUnits}U
                          </span>
                          <span className="hud-badge">⚡ {unitWatts}W</span>
                          <span className="hud-badge">{unit.status}</span>
                          {unit.category === 'compute' ? (
                            <span className="hud-badge">
                              {unit.servedRps.toFixed(0)}/
                              {unit.effectiveRps.toFixed(0)} RPS
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div
                        style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}
                      >
                        {unit.status === 'AWAITING_INSTALL' ? (
                          <button
                            type="button"
                            className="hud-btn hud-btn-active"
                            onClick={() =>
                              onDispatch({
                                type: 'INSTALL_HARDWARE',
                                instanceId: unit.id,
                              })
                            }
                          >
                            Instalar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`hud-btn ${hasIncident ? 'hud-btn-danger' : 'hud-btn-active'}`}
                            disabled={
                              unit.maintenanceCooldownRemaining > 0 &&
                              !hasIncident
                            }
                            onClick={() =>
                              onDispatch({
                                type: 'SMART_MAINTAIN',
                                target: {
                                  kind: 'hardware',
                                  instanceId: unit.id,
                                },
                              })
                            }
                          >
                            {hasIncident
                              ? 'Reparar'
                              : unit.maintenanceCooldownRemaining > 0
                                ? `CD (${unit.maintenanceCooldownRemaining}t)`
                                : 'Mantener'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={() => {
                            onSelectHardware(unit.id);
                            onSelectRack(null);
                          }}
                        >
                          Detalles
                        </button>
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={() =>
                            onDispatch({
                              type: 'SELL_HARDWARE',
                              instanceId: unit.id,
                            })
                          }
                        >
                          Retirar (+${salvage})
                        </button>
                      </div>
                    </div>
                  );
                })}

                {selectedRackPending.map((delivery) => {
                  const spec = HARDWARE_BY_ID[delivery.hardwareId];
                  return (
                    <div key={delivery.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">
                          En tránsito: {spec.name}
                        </span>
                        <span className="hud-card-sub">
                          {spec.rackUnits}U reservados · Llega en{' '}
                          {delivery.remainingTicks}t
                        </span>
                      </div>
                    </div>
                  );
                })}

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {gameState.racks.map((rack, idx) => (
                    <button
                      key={rack.id}
                      type="button"
                      className={`hud-btn ${rack.id === selectedRack.id ? 'hud-btn-active' : ''}`}
                      onClick={() => onSelectRack(rack.id)}
                    >
                      R{idx + 1} ({rack.usedU}/{rack.totalU}U)
                    </button>
                  ))}
                  {gameState.hardware
                    .filter((u) => u.rackId === null)
                    .map((unit) => (
                      <button
                        key={unit.id}
                        type="button"
                        className="hud-btn"
                        onClick={() => {
                          onSelectRack(null);
                          onSelectHardware(unit.id);
                        }}
                      >
                        {unit.hostname}
                      </button>
                    ))}
                </div>
              </div>
            ) : openTab === 'node' && selectedUnit ? (
              <div className="hud-list">
                <div className="hud-card">
                  <div className="hud-card-meta">
                    <span className="hud-card-title">
                      {selectedUnit.hostname} ·{' '}
                      {HARDWARE_BY_ID[selectedUnit.hardwareId].name}
                    </span>
                    <span className="hud-card-sub">
                      Estado: {selectedUnit.status} · ⚡{' '}
                      {estimateUnitDisplayWatts(selectedUnit)}W · RPS:{' '}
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
                    <button
                      type="button"
                      className="hud-btn"
                      onClick={() =>
                        onDispatch({
                          type: 'SELL_HARDWARE',
                          instanceId: selectedUnit.id,
                        })
                      }
                    >
                      Retirar (+$
                      {Math.round(
                        HARDWARE_BY_ID[selectedUnit.hardwareId].purchaseCost *
                          ECONOMY_CONFIG.salvageRefundRate,
                      )}
                      )
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {gameState.racks.map((rack, idx) => (
                    <button
                      key={rack.id}
                      type="button"
                      className="hud-btn"
                      onClick={() => onSelectRack(rack.id)}
                    >
                      R{idx + 1} ({rack.usedU}/{rack.totalU}U)
                    </button>
                  ))}
                  {gameState.hardware.map((unit) => (
                    <button
                      key={unit.id}
                      type="button"
                      className={`hud-btn ${unit.id === selectedUnit.id ? 'hud-btn-active' : ''}`}
                      onClick={() => {
                        onSelectRack(null);
                        onSelectHardware(unit.id);
                      }}
                    >
                      {unit.hostname}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {openTab === 'shop' ? (
              <div className="hud-list">
                <h3 className="hud-section-title">Armarios (4U)</h3>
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
                            +{cabinet.capacityU}U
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
                          Se coloca vacío en suelo · Aloja 1U/2U · Mant. $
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
                          : `Comprar Armario 4U ($${cabinet.purchaseCost})`}
                      </button>
                    </div>
                  );
                })}

                <h3 className="hud-section-title">Servidores (1U / 2U)</h3>
                {serverShopItems.map((item) => {
                  const isUnlocked =
                    item.requiredTechId === null ||
                    gameState.research.completedTechIds.includes(
                      item.requiredTechId,
                    );
                  const canAfford = gameState.money >= item.purchaseCost;
                  const needsRackSpace =
                    item.mountType === 'rack' &&
                    maxFreeUInAnyRack < item.rackUnits;
                  const nominalRps =
                    item.specs.kind === 'compute' ? item.specs.nominalRps : 0;
                  const rpsPerWatt =
                    item.powerDrawWatts > 0
                      ? nominalRps / item.powerDrawWatts
                      : 0;
                  const is2uEnterprise = item.id === 'hw_rack_2u_ent';
                  const sizeLabel =
                    item.mountType === 'rack'
                      ? `${item.rackUnits}U`
                      : 'Suelo (4U)';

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
                          ${item.purchaseCost} · Entrega {item.deliveryTicks}t ·
                          Mant. ${item.maintenanceCostPerTick.toFixed(2)}/t
                        </span>
                        {!isUnlocked && item.requiredTechId ? (
                          <span className="hud-badge hud-badge-warn">
                            Requiere I+D: {TECH_BY_ID[item.requiredTechId].name}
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
                            ? 'Sin huecos U: compra un Armario 4U'
                            : `Pedir $${item.purchaseCost}`}
                        </button>
                      )}
                    </div>
                  );
                })}

                <h3 className="hud-section-title">
                  Infraestructura (A/C · Red · SAI)
                </h3>
                {infraShopItems.map((item) => {
                  const isUnlocked =
                    item.requiredTechId === null ||
                    gameState.research.completedTechIds.includes(
                      item.requiredTechId,
                    );
                  const canAfford = gameState.money >= item.purchaseCost;
                  const needsRackSpace =
                    item.mountType === 'rack' &&
                    maxFreeUInAnyRack < item.rackUnits;
                  return (
                    <div key={item.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">{item.name}</span>
                        <div className="hud-badge-row">
                          <span className="hud-badge hud-badge-u">
                            {item.mountType === 'wall'
                              ? 'Pared (0U)'
                              : `${item.rackUnits}U`}
                          </span>
                          <span className="hud-badge">
                            ⚡ {item.powerDrawWatts}W
                          </span>
                          <span className="hud-badge">
                            Entrega {item.deliveryTicks}t
                          </span>
                        </div>
                        {!isUnlocked && item.requiredTechId ? (
                          <span className="hud-badge hud-badge-warn">
                            Requiere I+D: {TECH_BY_ID[item.requiredTechId].name}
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
                              type: 'BUY_HARDWARE',
                              hardwareId: item.id,
                            })
                          }
                        >
                          {needsRackSpace
                            ? 'Sin huecos U: compra un Armario 4U'
                            : `Pedir $${item.purchaseCost}`}
                        </button>
                      )}
                    </div>
                  );
                })}

                <div className="hud-card-sub">
                  Ciclo de facturación: {SIMULATION_CONFIG.billingCycleTicks} ticks ·
                  Rep: {Math.round(gameState.sla.reputation)}/100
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
                        Restante: {gameState.research.activeResearch.remainingTicks}/
                        {gameState.research.activeResearch.totalTicks}t
                      </span>
                    </div>
                  </div>
                ) : null}

                {ERA1_TECH_TREE.map((node) => {
                  const completed =
                    gameState.research.completedTechIds.includes(node.id);
                  const isResearching =
                    gameState.research.activeResearch?.techId === node.id;
                  const prereqsMet = node.prerequisites.every((p) =>
                    gameState.research.completedTechIds.includes(p),
                  );
                  const canStart =
                    !completed &&
                    !isResearching &&
                    gameState.research.activeResearch === null &&
                    prereqsMet &&
                    gameState.money >= node.moneyCost;

                  return (
                    <div key={node.id} className="hud-card">
                      <div className="hud-card-meta">
                        <span className="hud-card-title">{node.name}</span>
                        <span className="hud-card-sub">{node.description}</span>
                        <div className="hud-badge-row">
                          <span className="hud-badge">
                            Tier {String(node.tier).toUpperCase()}
                          </span>
                          <span className="hud-badge">${node.moneyCost}</span>
                          <span className="hud-badge">{node.researchTicks}t</span>
                          {!prereqsMet && !completed ? (
                            <span className="hud-badge hud-badge-warn">
                              Req:{' '}
                              {node.prerequisites
                                .map((p) => TECH_BY_ID[p].name)
                                .join(' + ')}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`hud-btn ${completed ? '' : 'hud-btn-active'}`}
                        disabled={!canStart}
                        onClick={() =>
                          onDispatch({ type: 'START_RESEARCH', techId: node.id })
                        }
                      >
                        {completed
                          ? 'Listo ✓'
                          : isResearching
                            ? `${gameState.research.activeResearch?.remainingTicks}t`
                            : `Investigar $${node.moneyCost}`}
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
            I+D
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
