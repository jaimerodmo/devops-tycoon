import { useEffect, useState } from 'react';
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
  PendingDelivery,
  SimulationSpeed,
} from '../engine/index.ts';
import './hud.css';

interface HudOverlayProps {
  readonly gameState: GameState;
  readonly selectedHardwareId: string | null;
  readonly selectedRackId: string | null;
  readonly rackInspectNonce?: number;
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

interface RackBayVisual {
  readonly key: string;
  readonly label: string;
  readonly spanU: number;
  readonly kind: '1u' | '2u' | 'infra' | 'pending' | 'empty';
}

function buildRackBayVisuals(
  totalU: number,
  units: readonly HardwareInstance[],
  pending: readonly PendingDelivery[],
): readonly RackBayVisual[] {
  const bays: RackBayVisual[] = [];
  let used = 0;

  const orderedUnits = [...units].sort((a, b) => {
    const aScore = a.category === 'compute' ? 0 : 1;
    const bScore = b.category === 'compute' ? 0 : 1;
    return aScore - bScore;
  });

  for (const unit of orderedUnits) {
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    const spanU = Math.max(1, Math.min(spec.rackUnits, totalU - used));
    if (used >= totalU) break;
    bays.push({
      key: unit.id,
      label:
        spec.category === 'compute'
          ? `[${spec.rackUnits}U] ${unit.hostname}`
          : `[${spec.rackUnits}U] ${spec.category === 'network' ? 'Switch' : 'SAI'}`,
      spanU,
      kind:
        spec.category !== 'compute'
          ? 'infra'
          : spec.rackUnits >= 2
            ? '2u'
            : '1u',
    });
    used += spanU;
  }

  for (const delivery of pending) {
    const spec = HARDWARE_BY_ID[delivery.hardwareId];
    const spanU = Math.max(1, Math.min(spec.rackUnits, totalU - used));
    if (used >= totalU) break;
    bays.push({
      key: delivery.id,
      label: `[${spec.rackUnits}U] En ruta (${delivery.remainingTicks}t)`,
      spanU,
      kind: 'pending',
    });
    used += spanU;
  }

  for (let i = used; i < totalU; i++) {
    bays.push({
      key: `empty_${i}`,
      label: '[Vacío]',
      spanU: 1,
      kind: 'empty',
    });
  }

  return bays;
}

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

export function HudOverlay({
  gameState,
  selectedHardwareId,
  selectedRackId,
  rackInspectNonce = 0,
  onSelectHardware,
  onSelectRack,
  onDispatch,
  onReset,
}: HudOverlayProps) {
  const [openTab, setOpenTab] = useState<DrawerTab>(null);

  // Automatically open the Rack Inspector when the user taps a 4U cabinet on the canvas
  useEffect(() => {
    if (rackInspectNonce > 0 && selectedRackId !== null) {
      setOpenTab('node');
    }
  }, [rackInspectNonce, selectedRackId]);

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

  const burnoutClass =
    gameState.engineer.burnout >= 80
      ? 'hud-val-err'
      : gameState.engineer.burnout >= 50
        ? 'hud-val-warn'
        : 'hud-val-ok';

  const toggleTab = (tab: Exclude<DrawerTab, null>): void => {
    setOpenTab((current) => (current === tab ? null : tab));
  };

  // Shop catalog dynamically driven from src/data/ (Armarios 4U, Servidores 1U/2U, Infraestructura)
  const serverShopItems = [...ERA1_HARDWARE]
    .filter((item) => item.category === 'compute')
    .sort((a, b) => {
      const aRank = a.mountType === 'rack' ? a.rackUnits : 99;
      const bRank = b.mountType === 'rack' ? b.rackUnits : 99;
      return aRank - bRank;
    });
  const infraShopItems = ERA1_HARDWARE.filter(
    (item) => item.category !== 'compute',
  );

  const maxFreeUInAnyRack = gameState.racks.reduce(
    (max, r) => Math.max(max, r.freeU),
    0,
  );

  const recentLogs = gameState.logs.slice(-14).reverse();

  // Compute live rack power, mounted units, and visual 4U bays when a 4U cabinet is selected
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
  const selectedRackBays = selectedRack
    ? buildRackBayVisuals(
        selectedRack.totalU,
        selectedRackUnits,
        selectedRackPending,
      )
    : [];

  const server1uSpec = HARDWARE_BY_ID.hw_rack_1u;
  const server2uSpec = HARDWARE_BY_ID.hw_rack_2u_ent;
  const is2uUnlocked =
    server2uSpec.requiredTechId === null ||
    gameState.research.completedTechIds.includes(server2uSpec.requiredTechId);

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
                  ? selectedRack
                    ? `Armario ${selectedRack.name}`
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
                      {selectedRack.totalU}U ocupados
                    </span>
                    <span className="hud-card-sub">
                      Libres: {selectedRack.freeU}U · Consumo del armario: ⚡{' '}
                      {Math.round(selectedRackWatts)}W (PDU 25W + equipos)
                    </span>
                    <div
                      className="hud-bay-grid"
                      aria-label={`Bahías del armario: ${selectedRack.usedU} de ${selectedRack.totalU}U ocupados`}
                    >
                      {selectedRackBays.map((bay) => (
                        <span
                          key={bay.key}
                          className={`hud-bay-slot ${
                            bay.kind === '2u'
                              ? 'hud-bay-slot-2u'
                              : bay.kind === '1u'
                                ? 'hud-bay-slot-1u'
                                : bay.kind === 'infra'
                                  ? 'hud-bay-slot-infra'
                                  : bay.kind === 'pending'
                                    ? 'hud-bay-slot-pending'
                                    : 'hud-bay-slot-empty'
                          }`}
                        >
                          {bay.label}
                        </span>
                      ))}
                    </div>
                    <div className="hud-quick-mount-row">
                      <button
                        type="button"
                        className="hud-btn hud-btn-active"
                        disabled={
                          selectedRack.freeU < server1uSpec.rackUnits ||
                          gameState.money < server1uSpec.purchaseCost
                        }
                        onClick={() =>
                          onDispatch({
                            type: 'BUY_SERVER',
                            hardwareId: 'hw_rack_1u',
                            rackId: selectedRack.id,
                          })
                        }
                      >
                        {selectedRack.freeU < server1uSpec.rackUnits
                          ? 'Sin hueco 1U'
                          : `+ Montar 1U ($${server1uSpec.purchaseCost})`}
                      </button>

                      {is2uUnlocked ? (
                        <button
                          type="button"
                          className="hud-btn hud-btn-active"
                          disabled={
                            selectedRack.freeU < server2uSpec.rackUnits ||
                            gameState.money < server2uSpec.purchaseCost
                          }
                          onClick={() =>
                            onDispatch({
                              type: 'BUY_SERVER',
                              hardwareId: 'hw_rack_2u_ent',
                              rackId: selectedRack.id,
                            })
                          }
                        >
                          {selectedRack.freeU < server2uSpec.rackUnits
                            ? 'Requiere 2U libres'
                            : `+ Montar 2U ($${server2uSpec.purchaseCost})`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="hud-btn"
                          onClick={() => setOpenTab('tech')}
                        >
                          Desbloquear 2U (I+D)
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {selectedRackUnits.length === 0 &&
                selectedRackPending.length === 0 ? (
                  <div className="hud-card">
                    <span className="hud-card-sub">
                      Armario vacío ({selectedRack.totalU}U disponibles). Usa
                      los botones rápidos de arriba para montar servidores 1U o
                      2U directamente en este armario.
                    </span>
                  </div>
                ) : null}

                {selectedRackUnits.map((unit) => {
                  const spec = HARDWARE_BY_ID[unit.hardwareId];
                  const unitWatts = estimateUnitDisplayWatts(unit);
                  const refund = Math.round(
                    spec.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
                  );
                  const hasIncident = gameState.activeIncidents.some(
                    (inc) => inc.targetHardwareId === unit.id,
                  );
                  const isBusyOnUnit =
                    gameState.engineer.activeTask?.targetHardwareId ===
                      unit.id || unit.status === 'INSTALLING';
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
                          className="hud-btn hud-btn-danger"
                          disabled={isBusyOnUnit}
                          onClick={() =>
                            onDispatch({
                              type: 'SELL_HARDWARE',
                              instanceId: unit.id,
                            })
                          }
                        >
                          Retirar (+${refund})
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
                      className="hud-btn hud-btn-danger"
                      disabled={
                        gameState.engineer.activeTask?.targetHardwareId ===
                          selectedUnit.id ||
                        selectedUnit.status === 'INSTALLING'
                      }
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
                          Armario vacío de suelo para montar servidores 1U/2U ·
                          Mant. ${cabinet.maintenanceCostPerTick.toFixed(2)}/t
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
                            Sin huecos U: compra un Armario 4U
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
                            : `Comprar ${sizeLabel} ($${item.purchaseCost})`}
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
                            {item.mountType === 'wall'
                              ? 'Pared (0U)'
                              : `${item.rackUnits}U`}
                          </span>
                          <span className="hud-badge">
                            ⚡ {item.idlePowerDrawWatts}-{item.powerDrawWatts}W
                          </span>
                          <span className="hud-badge">
                            Entrega {item.deliveryTicks}t
                          </span>
                        </div>
                        {!isUnlocked && item.requiredTechId ? (
                          <span className="hud-badge hud-badge-warn">
                            Requiere I+D: {TECH_BY_ID[item.requiredTechId].name}
                          </span>
                        ) : coolingAtCap ? (
                          <span className="hud-badge hud-badge-warn">
                            Límite de unidades murales alcanzado
                          </span>
                        ) : needsRackSpace ? (
                          <span className="hud-badge hud-badge-warn">
                            Sin huecos U: compra un Armario 4U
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
                          disabled={!canAfford || needsRackSpace || coolingAtCap}
                          onClick={() =>
                            onDispatch({
                              type: 'BUY_HARDWARE',
                              hardwareId: item.id,
                            })
                          }
                        >
                          {coolingAtCap
                            ? 'Máx. pared'
                            : needsRackSpace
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
