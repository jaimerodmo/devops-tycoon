import { useEffect, useState } from 'react';
import {
  ALL_HARDWARE,
  ECONOMY_CONFIG,
  HARDWARE_BY_ID,
  MAINTENANCE_CONFIG,
  THERMAL_CONFIG,
} from '../data/index.ts';
import { getEffectiveHardwarePrice } from '../engine/index.ts';
import type {
  ActiveIncident,
  GameAction,
  GameState,
  HardwareInstance,
} from '../engine/index.ts';
import { isServerHostDown } from './debugTerminalHelpers.ts';
import {
  countServerDiagnosticIncidents,
  estimateUnitDisplayWatts,
  findServerDiagnosticIncident,
  getComputeServerTelemetry,
} from './rackTelemetryHelpers.ts';
import { formatMarketMultiplier } from './worldNewsHelpers.ts';
import './equipmentFrontView.css';

interface EquipmentFrontViewProps {
  readonly gameState: GameState;
  readonly unit: HardwareInstance;
  readonly onSelectHardware: (id: string) => void;
  readonly onClose: () => void;
  readonly onOpenDebug?: (incidentId: string, unit: HardwareInstance) => void;
  readonly onDispatch: (action: GameAction) => void;
}

function getLedState(
  unit: HardwareInstance,
  hasIncident: boolean,
): 'ok' | 'warn' | 'err' | 'off' {
  if (
    !unit.isPoweredOn ||
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING'
  ) {
    return 'off';
  }
  if (
    hasIncident ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'POWER_OUTAGE' ||
    unit.status === 'THERMAL_SHUTDOWN' ||
    unit.status === 'DISK_FULL' ||
    unit.status === 'NETWORK_ISOLATED'
  ) {
    return 'err';
  }
  if (
    unit.status === 'DEGRADED' ||
    unit.status === 'THERMAL_THROTTLED' ||
    unit.status === 'HUNG' ||
    unit.status === 'REBOOTING'
  ) {
    return 'warn';
  }
  return 'ok';
}

function getShortStatusTag(
  unit: HardwareInstance,
  hasIncident: boolean,
  diagnosticIncident: ActiveIncident | null = null,
): string | null {
  if (unit.status === 'AWAITING_INSTALL') return 'SIN INSTALAR';
  if (unit.status === 'INSTALLING') return 'INSTALANDO';
  if (unit.status === 'REBOOTING') return `REBOOT ${unit.rebootRemainingTicks}t`;
  if (diagnosticIncident !== null) {
    return isServerHostDown(diagnosticIncident, unit)
      ? 'SIN RESP.'
      : 'DEGRADADO';
  }
  if (unit.status === 'OFFLINE_FAULT') return 'SIN RESP.';
  if (unit.status === 'POWER_OUTAGE') return 'APAGÓN';
  if (unit.status === 'DISK_FULL') return 'DISCO 100%';
  if (unit.status === 'HUNG') return 'COLGADO';
  if (unit.status === 'OFFLINE_BROKEN') return 'AVERÍA';
  if (unit.status === 'NETWORK_ISOLATED') return 'SIN RED';
  if (unit.status === 'THERMAL_SHUTDOWN') return 'APAG. TÉRM.';
  if (unit.status === 'THERMAL_THROTTLED') return 'CALIENTE';
  if (unit.status === 'OFFLINE_MANUAL') return 'APAGADO';
  if (hasIncident) return 'INCIDENTE';
  return null;
}

function getTypeHeaderMeta(unit: HardwareInstance): {
  readonly prefix: string;
  readonly switchPrefix: string;
  readonly badgeClass: string;
} {
  if (unit.category === 'network') {
    return {
      prefix: 'EDGE FW',
      switchPrefix: 'FW',
      badgeClass: 'efv-type-badge-net',
    };
  }
  if (unit.category === 'cooling') {
    if (unit.hardwareId === 'hw_cooling_chiller') {
      return {
        prefix: 'CHILLER',
        switchPrefix: 'CH',
        badgeClass: 'efv-type-badge-cooling',
      };
    }
    if (unit.hardwareId === 'hw_cooling_crac') {
      return {
        prefix: 'CRAC',
        switchPrefix: 'CR',
        badgeClass: 'efv-type-badge-cooling',
      };
    }
    return {
      prefix: 'A/C SPLIT',
      switchPrefix: 'AC',
      badgeClass: 'efv-type-badge-cooling',
    };
  }
  if (unit.category === 'power') {
    return {
      prefix: 'SAI 4kVA',
      switchPrefix: 'SAI',
      badgeClass: 'efv-type-badge-power',
    };
  }
  return {
    prefix: 'TORRE',
    switchPrefix: 'T',
    badgeClass: 'efv-type-badge-compute',
  };
}

export function EquipmentFrontView({
  gameState,
  unit,
  onSelectHardware,
  onClose,
  onOpenDebug,
  onDispatch,
}: EquipmentFrontViewProps) {
  const [confirmDelete, setConfirmDelete] = useState<{
    readonly unitId: string;
    readonly id: string;
  } | null>(null);
  const confirmDeleteId =
    confirmDelete?.unitId === unit.id ? confirmDelete.id : null;
  const setConfirmDeleteId = (id: string | null) => {
    setConfirmDelete(id === null ? null : { unitId: unit.id, id });
  };

  useEffect(() => {
    if (confirmDeleteId === null) return;
    const timer = window.setTimeout(() => setConfirmDelete(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const spec = HARDWARE_BY_ID[unit.hardwareId];
  const unitWatts = estimateUnitDisplayWatts(unit, gameState);
  const refund = Math.round(
    spec.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
  );

  const diagnosticIncident = findServerDiagnosticIncident(gameState, unit);
  const hasRelevantIncident =
    diagnosticIncident !== null ||
    gameState.activeIncidents.some(
      (inc) =>
        inc.targetHardwareId === unit.id ||
        (unit.category === 'network' &&
          gameState.traffic.rateLimitRemainingTicks === 0 &&
          inc.incidentId === 'inc_traffic_spike'),
    );
  const ledState = getLedState(unit, hasRelevantIncident);
  const statusTag = getShortStatusTag(
    unit,
    hasRelevantIncident,
    diagnosticIncident,
  );
  const isRunning =
    ledState !== 'off' &&
    unit.status !== 'OFFLINE_BROKEN' &&
    unit.status !== 'OFFLINE_FAULT' &&
    unit.status !== 'POWER_OUTAGE';

  const isBusy =
    gameState.engineer.activeTask?.targetHardwareId === unit.id ||
    unit.status === 'INSTALLING';
  const onCooldown =
    unit.maintenanceCooldownRemaining > 0 && !hasRelevantIncident;
  const isArmedDelete = confirmDeleteId === unit.id;

  // Peer standalone units of the same hardware type (or any cooling tier) for fast 1-tap switching in header
  const peerUnits = gameState.hardware.filter(
    (h) =>
      h.rackId === null &&
      (unit.category === 'cooling'
        ? h.category === 'cooling'
        : h.hardwareId === unit.hardwareId),
  );
  const peerIdx = peerUnits.findIndex((h) => h.id === unit.id);
  const headerMeta = getTypeHeaderMeta(unit);
  const headerBadgeLabel =
    peerUnits.length > 1 && peerIdx >= 0
      ? `${headerMeta.prefix} #${peerIdx + 1}`
      : headerMeta.prefix;

  const handleMaintainTap = (): void => {
    setConfirmDeleteId(null);
    if (unit.status === 'AWAITING_INSTALL') {
      onDispatch({ type: 'INSTALL_HARDWARE', instanceId: unit.id });
    } else {
      onDispatch({
        type: 'SMART_MAINTAIN',
        target: { kind: 'hardware', instanceId: unit.id },
      });
    }
  };

  const handleDeleteTap = (): void => {
    if (isArmedDelete) {
      setConfirmDeleteId(null);
      onDispatch({ type: 'SELL_HARDWARE', instanceId: unit.id });
      onClose();
    } else {
      setConfirmDeleteId(unit.id);
    }
  };

  const renderActionDock = (maintainLabel: string) => (
    <div className="efv-action-dock">
      {diagnosticIncident !== null && onOpenDebug ? (
        <button
          type="button"
          className="efv-action-btn efv-btn-debug"
          aria-label={`Abrir terminal de diagnóstico en ${unit.hostname}`}
          onClick={() => {
            setConfirmDeleteId(null);
            onOpenDebug(diagnosticIncident.id, unit);
          }}
        >
          <span>&gt;_ Debug</span>
        </button>
      ) : null}

      {diagnosticIncident !== null ? null : unit.status === 'AWAITING_INSTALL' ? (
        <button
          type="button"
          className="efv-action-btn efv-btn-install"
          aria-label={`Instalar ${unit.hostname}`}
          onClick={handleMaintainTap}
        >
          <span aria-hidden="true">⚡</span>
          <span>Instalar</span>
        </button>
      ) : (
        <button
          type="button"
          className={`efv-action-btn ${
            hasRelevantIncident
              ? 'efv-btn-alert'
              : onCooldown
                ? 'efv-btn-cd'
                : 'efv-btn-maintain'
          }`}
          disabled={onCooldown}
          aria-label={
            hasRelevantIncident
              ? `Reparar incidente en ${unit.hostname}`
              : onCooldown
                ? `Cooldown ${unit.maintenanceCooldownRemaining} ticks en ${unit.hostname}`
                : `${maintainLabel} en ${unit.hostname}`
          }
          onClick={handleMaintainTap}
        >
          <span aria-hidden="true">🔧</span>
          <span>
            {hasRelevantIncident
              ? 'Reparar'
              : onCooldown
                ? `${unit.maintenanceCooldownRemaining}t`
                : maintainLabel}
          </span>
        </button>
      )}

      <button
        type="button"
        className={`efv-action-btn ${
          isArmedDelete ? 'efv-btn-delete-confirm' : 'efv-btn-delete'
        }`}
        disabled={isBusy}
        aria-label={
          isArmedDelete
            ? `Confirmar retirar ${unit.hostname} (+$${refund})`
            : `Retirar ${unit.hostname}`
        }
        onClick={handleDeleteTap}
      >
        {isArmedDelete ? (
          <span>✓ +${refund}</span>
        ) : (
          <span aria-hidden="true">🗑</span>
        )}
      </button>
    </div>
  );

  const renderFaceplate = () => {
    // 1. Firewall Perimetral / Edge Router
    if (unit.category === 'network') {
      const baseMaxRps = spec.specs.kind === 'network' ? spec.specs.maxRps : 600;
      const capRps = Math.round(
        unit.effectiveRps > 0 ? unit.effectiveRps : baseMaxRps,
      );
      const curRps = Math.round(unit.servedRps);
      const loadPct =
        capRps > 0
          ? Math.max(0, Math.min(100, Math.round((curRps / capRps) * 100)))
          : 0;
      const fillClass =
        hasRelevantIncident || ledState === 'err'
          ? 'efv-meter-fill-err'
          : loadPct >= 85
            ? 'efv-meter-fill-warn'
            : 'efv-meter-fill-net';
      const rateLimitActive = gameState.traffic.rateLimitRemainingTicks > 0;

      return (
        <div
          className={`efv-chassis efv-chassis-edge ${
            hasRelevantIncident ? 'efv-chassis-incident' : ''
          }`}
        >
          <span className="efv-rivet efv-rivet-tl" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-tr" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-bl" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-br" aria-hidden="true" />

          <div className="efv-top-strip">
            <div className="efv-top-id">
              <span
                className={`efv-led efv-led-${ledState}`}
                aria-hidden="true"
              />
              <span className="efv-hostname">{unit.hostname}</span>
              {rateLimitActive ? (
                <span className="efv-chip efv-chip-cool">
                  🛡 RL {gameState.traffic.rateLimitRemainingTicks}t
                </span>
              ) : null}
              {unit.maintenanceBoostRemainingTicks > 0 ? (
                <span className="efv-chip efv-chip-boost">
                  +{Math.round(MAINTENANCE_CONFIG.networkCapacityBonusRatio * 100)}
                  % · {unit.maintenanceBoostRemainingTicks}t
                </span>
              ) : null}
              {statusTag ? (
                <span className="efv-chip efv-chip-alert">{statusTag}</span>
              ) : null}
            </div>
            <span className="efv-chip efv-chip-net">⚡ {unitWatts}W</span>
          </div>

          <div className="efv-edge-ports-panel" aria-hidden="true">
            <div className="efv-port-group">
              <span className="efv-port-group-label efv-port-group-label-wan">
                WAN
              </span>
              <div className="efv-port-row">
                <span className="efv-rj45 efv-rj45-wan">
                  <span
                    className={`efv-port-led ${
                      ledState === 'ok'
                        ? 'efv-port-led-wan'
                        : `efv-port-led-${ledState}`
                    }`}
                  />
                  <span
                    className={`efv-port-led efv-port-led-${ledState}`}
                    style={{ animationDelay: '220ms' }}
                  />
                </span>
              </div>
            </div>

            <span className="efv-edge-divider" />

            <div className="efv-port-group">
              <span className="efv-port-group-label">LAN 1–6</span>
              <div className="efv-port-row">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <span key={idx} className="efv-rj45">
                    <span
                      className={`efv-port-led efv-port-led-${ledState}`}
                      style={{ animationDelay: `${idx * 150}ms` }}
                    />
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="efv-meter-wrap">
            <div className="efv-meter-row">
              <span>TRÁFICO EDGE</span>
              <span>
                {curRps} / {capRps} RPS
              </span>
            </div>
            <div
              className="efv-meter-track"
              aria-label={`Carga Edge ${curRps} de ${capRps} RPS`}
            >
              <div
                className={`efv-meter-fill ${fillClass}`}
                style={{ width: `${loadPct}%` }}
              />
            </div>
          </div>

          {renderActionDock('Purgar caché')}
        </div>
      );
    }

    // 2. Aire Acondicionado Split / CRAC / Chiller
    if (unit.category === 'cooling') {
      const roomTempC = gameState.room.temperatureC;
      const tempTone =
        roomTempC >= 36 ? 'err' : roomTempC >= 28 ? 'warn' : 'ok';
      const hasBoost = unit.maintenanceBoostRemainingTicks > 0;
      const filterPct = Math.round(
        Math.max(0, Math.min(100, unit.filterHealth)),
      );
      const filterTone =
        filterPct < 30 ? 'err' : filterPct < 60 ? 'warn' : 'ok';
      const filterFactor =
        THERMAL_CONFIG.minFilterCoolingEfficiency +
        (1 - THERMAL_CONFIG.minFilterCoolingEfficiency) * (filterPct / 100);
      const turboCoolPct = Math.round(
        (THERMAL_CONFIG.acTurboCoolingMultiplier - 1) * 100,
      );
      const turboPowerPct = Math.round(
        (THERMAL_CONFIG.acTurboPowerMultiplier - 1) * 100,
      );
      const containmentMult = gameState.room.hasColdAisleContainment
        ? THERMAL_CONFIG.coldAisleContainmentMultiplier
        : 1;
      const coolingPower = isRunning
        ? spec.coolingCapacityUnits *
          filterFactor *
          (unit.turboMode ? THERMAL_CONFIG.acTurboCoolingMultiplier : 1) *
          (hasBoost ? 1 + MAINTENANCE_CONFIG.coolingBonusRatio : 1) *
          containmentMult
        : 0;
      const canControlCooling =
        unit.status !== 'AWAITING_INSTALL' && unit.status !== 'INSTALLING';
      const unlockedUpgrades = ALL_HARDWARE.filter(
        (item) =>
          item.category === 'cooling' &&
          item.coolingCapacityUnits > spec.coolingCapacityUnits &&
          (item.requiredTechId === null ||
            gameState.research.completedTechIds.includes(item.requiredTechId)),
      );
      const hwMarket = formatMarketMultiplier(
        gameState.activeWorldEvent.hardwarePriceMultiplier,
      );
      const hasPriceShift = hwMarket.signedPercent !== 0;
      const tierChassisClass =
        unit.hardwareId === 'hw_cooling_chiller'
          ? 'efv-chassis-ac-chiller'
          : unit.hardwareId === 'hw_cooling_crac'
            ? 'efv-chassis-ac-crac'
            : '';

      return (
        <div
          className={`efv-chassis efv-chassis-ac ${tierChassisClass} ${
            unit.turboMode ? 'efv-chassis-ac-turbo' : ''
          } ${hasRelevantIncident ? 'efv-chassis-incident' : ''}`}
        >
          <span className="efv-rivet efv-rivet-tl" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-tr" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-bl" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-br" aria-hidden="true" />

          <div className="efv-top-strip">
            <div className="efv-top-id">
              <span
                className={`efv-led efv-led-${ledState}`}
                aria-hidden="true"
              />
              <span className="efv-hostname efv-hostname-dark">
                {unit.hostname}
              </span>
              {unit.turboMode ? (
                <span className="efv-chip efv-chip-turbo">❄️ TURBO</span>
              ) : null}
              {hasBoost ? (
                <span className="efv-chip efv-chip-boost">
                  ❄ BOOST {unit.maintenanceBoostRemainingTicks}t
                </span>
              ) : null}
              {statusTag ? (
                <span className="efv-chip efv-chip-alert">{statusTag}</span>
              ) : null}
            </div>
            <span className="efv-chip efv-chip-cool">⚡ {unitWatts}W</span>
          </div>

          <div className="efv-ac-body">
            <div className="efv-ac-vents" aria-hidden="true">
              <span
                className={`efv-ac-louver ${isRunning ? 'efv-ac-louver-active' : ''} ${
                  unit.turboMode && isRunning ? 'efv-ac-louver-turbo' : ''
                }`}
              />
              <span
                className={`efv-ac-louver ${isRunning ? 'efv-ac-louver-active' : ''} ${
                  unit.turboMode && isRunning ? 'efv-ac-louver-turbo' : ''
                }`}
              />
              <span
                className={`efv-ac-louver ${isRunning ? 'efv-ac-louver-active' : ''} ${
                  unit.turboMode && isRunning ? 'efv-ac-louver-turbo' : ''
                }`}
              />
              {isRunning ? (
                <div className="efv-ac-airflow">
                  <span
                    className={`efv-ac-breeze ${unit.turboMode ? 'efv-ac-breeze-turbo' : ''}`}
                  />
                  <span
                    className={`efv-ac-breeze ${unit.turboMode ? 'efv-ac-breeze-turbo' : ''}`}
                  />
                  <span
                    className={`efv-ac-breeze ${unit.turboMode ? 'efv-ac-breeze-turbo' : ''}`}
                  />
                </div>
              ) : null}
            </div>

            <div
              className="efv-ac-display"
              aria-label={`Temperatura de sala ${roomTempC.toFixed(1)} grados, refrigeración menos ${coolingPower.toFixed(1)} unidades`}
            >
              <span className={`efv-ac-temp efv-ac-temp-${tempTone}`}>
                {roomTempC.toFixed(1)}°C
              </span>
              <span className="efv-ac-cool-rate">
                ❄ -{coolingPower.toFixed(1)}u
              </span>
            </div>
          </div>

          <button
            type="button"
            className={`efv-ac-turbo-switch ${
              unit.turboMode ? 'efv-ac-turbo-switch-on' : ''
            }`}
            aria-pressed={unit.turboMode}
            disabled={!canControlCooling}
            aria-label={`Modo Turbo ${unit.turboMode ? 'activado' : 'desactivado'}: más ${turboCoolPct}% frío y más ${turboPowerPct}% vatios`}
            onClick={() =>
              onDispatch({
                type: 'TOGGLE_AC_TURBO',
                instanceId: unit.id,
              })
            }
          >
            <span className="efv-ac-turbo-left">
              <span className="efv-ac-turbo-title">❄️ Turbo</span>
              <span className="efv-ac-turbo-meta">
                +{turboCoolPct}% frío · +{turboPowerPct}% W
              </span>
            </span>
            <span className="efv-ac-turbo-pill">
              {unit.turboMode ? 'ON' : 'OFF'}
            </span>
          </button>

          <div className="efv-ac-filter-dock">
            <div
              className="efv-ac-filter-meter"
              aria-label={`Estado de filtros ${filterPct}%`}
            >
              <div className="efv-ac-filter-row">
                <span>FILTROS</span>
                <span className={`efv-ac-filter-pct efv-ac-filter-pct-${filterTone}`}>
                  {filterPct}%
                </span>
              </div>
              <div className="efv-meter-track">
                <div
                  className={`efv-meter-fill efv-filter-fill-${filterTone}`}
                  style={{ width: `${filterPct}%` }}
                />
              </div>
            </div>

            {unit.status === 'AWAITING_INSTALL' ? (
              <button
                type="button"
                className="efv-action-btn efv-btn-install efv-ac-clean-btn"
                aria-label={`Instalar ${unit.hostname}`}
                onClick={handleMaintainTap}
              >
                <span aria-hidden="true">⚡</span>
                <span>Instalar</span>
              </button>
            ) : (
              <button
                type="button"
                className={`efv-action-btn efv-ac-clean-btn ${
                  hasRelevantIncident
                    ? 'efv-btn-alert'
                    : onCooldown
                      ? 'efv-btn-cd'
                      : 'efv-btn-maintain'
                }`}
                disabled={onCooldown}
                aria-label={
                  hasRelevantIncident
                    ? `Reparar incidente en ${unit.hostname}`
                    : onCooldown
                      ? `Cooldown ${unit.maintenanceCooldownRemaining} ticks en ${unit.hostname}`
                      : `Limpiar filtros en ${unit.hostname} (${filterPct}%)`
                }
                onClick={handleMaintainTap}
              >
                <span aria-hidden="true">🔧</span>
                <span>
                  {hasRelevantIncident
                    ? 'Reparar'
                    : onCooldown
                      ? `${unit.maintenanceCooldownRemaining}t`
                      : 'Limpiar'}
                </span>
              </button>
            )}

            <button
              type="button"
              className={`efv-action-btn ${
                isArmedDelete ? 'efv-btn-delete-confirm' : 'efv-btn-delete'
              }`}
              disabled={isBusy}
              aria-label={
                isArmedDelete
                  ? `Confirmar retirar ${unit.hostname} (+$${refund})`
                  : `Retirar ${unit.hostname}`
              }
              onClick={handleDeleteTap}
            >
              {isArmedDelete ? (
                <span>✓ +${refund}</span>
              ) : (
                <span aria-hidden="true">🗑</span>
              )}
            </button>
          </div>

          {unlockedUpgrades.length > 0 ? (
            <div
              className="efv-ac-upgrades"
              role="group"
              aria-label="Mejoras de climatización disponibles"
            >
              {unlockedUpgrades.map((target) => {
                const effectiveTargetCost = getEffectiveHardwarePrice(
                  target.purchaseCost,
                  gameState.activeWorldEvent,
                );
                const baseUpgradeCost = Math.max(0, target.purchaseCost - refund);
                const upgradeCost = Math.max(0, effectiveTargetCost - refund);
                const canAfford = gameState.money >= upgradeCost;
                const shortName =
                  target.id === 'hw_cooling_chiller' ? 'Chiller' : 'CRAC';
                return (
                  <button
                    key={target.id}
                    type="button"
                    className="efv-ac-upgrade-btn"
                    disabled={!canControlCooling || !canAfford}
                    aria-label={`Mejorar a ${shortName} por $${upgradeCost} (${target.coolingCapacityUnits}u de enfriamiento)`}
                    onClick={() =>
                      onDispatch({
                        type: 'UPGRADE_COOLING_UNIT',
                        instanceId: unit.id,
                        targetHardwareId: target.id,
                      })
                    }
                  >
                    <span className="efv-ac-upgrade-main">
                      ⬆ Mejorar a {shortName}
                    </span>
                    <span className="efv-ac-upgrade-sub">
                      ❄ -{target.coolingCapacityUnits.toFixed(0)}u ·{' '}
                      {hasPriceShift ? (
                        <s className="efv-price-strike">${baseUpgradeCost}</s>
                      ) : null}{' '}
                      ${upgradeCost}
                      {hasPriceShift ? ` 📰${hwMarket.percentText}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      );
    }

    // 3. SAI de Suelo Centralizado (Real battery telemetry from room.upsBatteryPercent)
    if (unit.category === 'power') {
      const backupWatts =
        spec.specs.kind === 'power' ? spec.specs.backupCapacityWatts : 4000;
      const backupTicks =
        spec.specs.kind === 'power' ? spec.specs.backupDurationTicks : 50;
      const psuProtectionPct =
        spec.specs.kind === 'power'
          ? Math.round((1 - spec.specs.psuFailureMultiplier) * 100)
          : 80;
      const chargePct = !isRunning
        ? 0
        : Math.max(0, Math.min(100, Math.round(gameState.room.upsBatteryPercent)));
      const filledSegments = Math.round((chargePct / 100) * 5);

      return (
        <div
          className={`efv-chassis efv-chassis-ups ${
            hasRelevantIncident ? 'efv-chassis-incident' : ''
          }`}
        >
          <span className="efv-rivet efv-rivet-tl" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-tr" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-bl" aria-hidden="true" />
          <span className="efv-rivet efv-rivet-br" aria-hidden="true" />

          <div className="efv-top-strip">
            <div className="efv-top-id">
              <span
                className={`efv-led efv-led-${ledState}`}
                aria-hidden="true"
              />
              <span className="efv-hostname">{unit.hostname}</span>
              <span className="efv-chip efv-chip-ups">
                🛡 -{psuProtectionPct}% PSU
              </span>
              {unit.maintenanceBoostRemainingTicks > 0 ? (
                <span className="efv-chip efv-chip-boost">
                  -{Math.round(MAINTENANCE_CONFIG.powerDrawReductionRatio * 100)}%
                  W · {unit.maintenanceBoostRemainingTicks}t
                </span>
              ) : null}
              {statusTag ? (
                <span className="efv-chip efv-chip-alert">{statusTag}</span>
              ) : null}
            </div>
            <span className="efv-chip efv-chip-ups">⚡ {unitWatts}W</span>
          </div>

          <div className="efv-ups-stripe" aria-hidden="true" />

          <div className="efv-ups-panel">
            <div
              className="efv-ups-lcd"
              aria-label={`Carga SAI ${chargePct} por ciento, respaldo ${backupWatts} vatios`}
            >
              <span className="efv-ups-bolt" aria-hidden="true">
                ⚡
              </span>
              <div className="efv-ups-lcd-info">
                <div className="efv-ups-lcd-top">
                  <span>{chargePct}%</span>
                  <span>
                    {backupWatts}W · {backupTicks}t
                  </span>
                </div>
                <div className="efv-ups-segments" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((seg) => (
                    <span
                      key={seg}
                      className={`efv-ups-seg ${
                        seg < filledSegments
                          ? hasRelevantIncident || chargePct < 35
                            ? 'efv-ups-seg-warn'
                            : 'efv-ups-seg-on'
                          : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="efv-ups-vents" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>

          {renderActionDock('Test SAI')}
        </div>
      );
    }

    // 4. Servidor Torre (Standalone Floor Compute)
    const diagnosticCount = countServerDiagnosticIncidents(gameState, unit);
    const telemetry = getComputeServerTelemetry(
      unit,
      gameState,
      hasRelevantIncident,
    );
    const towerRunning = isRunning && telemetry.isPoweredOn;
    const towerLedState = !telemetry.isPoweredOn ? 'off' : ledState;
    const diskPct = Math.max(
      0,
      Math.min(100, Math.round(unit.diskUsedRatio * 100)),
    );
    const fillClass =
      hasRelevantIncident || towerLedState === 'err'
        ? 'efv-meter-fill-err'
        : telemetry.effectiveOcTier === 2
          ? 'efv-meter-fill-oc2'
          : telemetry.effectiveOcTier === 1 || telemetry.loadPct >= 88
            ? 'efv-meter-fill-warn'
            : 'efv-meter-fill-compute';
    const fanSpeedClass = !towerRunning
      ? 'efv-fan-rotor-stopped'
      : telemetry.effectiveOcTier > 0 || telemetry.loadPct >= 75
        ? 'efv-fan-rotor-fast'
        : '';
    const chipOcClass = !telemetry.isPoweredOn
      ? 'efv-chip-off'
      : telemetry.effectiveOcTier === 2
        ? 'efv-chip-oc-2'
        : telemetry.effectiveOcTier === 1
          ? 'efv-chip-oc-1'
          : '';

    return (
      <div
        className={`efv-chassis efv-chassis-tower ${
          !telemetry.isPoweredOn ? 'efv-chassis-powered-off' : ''
        } ${
          telemetry.effectiveOcTier > 0
            ? `efv-chassis-oc-${telemetry.effectiveOcTier}`
            : ''
        } ${hasRelevantIncident ? 'efv-chassis-incident' : ''}`}
      >
        <span className="efv-rivet efv-rivet-tl" aria-hidden="true" />
        <span className="efv-rivet efv-rivet-tr" aria-hidden="true" />
        <span className="efv-rivet efv-rivet-bl" aria-hidden="true" />
        <span className="efv-rivet efv-rivet-br" aria-hidden="true" />

        <div className="efv-top-strip">
          <div className="efv-top-id">
            <span
              className={`efv-led efv-led-${towerLedState}`}
              aria-hidden="true"
            />
            <span className="efv-hostname">{unit.hostname}</span>
            {unit.maintenanceBoostRemainingTicks > 0 ? (
              <span className="efv-chip efv-chip-boost">
                +{Math.round(MAINTENANCE_CONFIG.computeEfficiencyBonusRatio * 100)}
                % · {unit.maintenanceBoostRemainingTicks}t
              </span>
            ) : null}
            {diagnosticCount >= 2 ? (
              <span
                className="efv-chip efv-chip-multi-fault"
                aria-label={`${diagnosticCount} fallos activos en ${unit.hostname}`}
              >
                ⚠ {diagnosticCount} fallos
              </span>
            ) : null}
            {statusTag && telemetry.isPoweredOn ? (
              <span className="efv-chip efv-chip-alert">{statusTag}</span>
            ) : null}
          </div>
          <span className={`efv-chip ${chipOcClass}`}>
            {telemetry.isPoweredOn ? `⚡ ${telemetry.displayWatts}W` : 'OFF · 0W'}
          </span>
        </div>

        <div className="efv-tower-grid">
          <div className="efv-tower-bays">
            <div className="efv-tower-drive" aria-label={`Disco ${diskPct}%`}>
              <span className="efv-tower-drive-slot" aria-hidden="true" />
              <span className="efv-tower-drive-meta">HDD {diskPct}%</span>
            </div>
            <div className="efv-tower-drive" aria-hidden="true">
              <span className="efv-tower-drive-slot" />
              <span className="efv-tower-drive-meta">
                RAM {Math.round(unit.ramUsedRatio * 100)}%
              </span>
            </div>
            <div className="efv-tower-leds" aria-hidden="true">
              <span className="efv-mini-led-item">
                <span
                  className={`efv-mini-led-dot efv-led-${towerRunning ? 'ok' : 'off'}`}
                />
                PWR
              </span>
              <span className="efv-mini-led-item">
                <span
                  className={`efv-mini-led-dot efv-led-${
                    !towerRunning ? 'off' : diskPct >= 85 ? 'err' : 'ok'
                  }`}
                />
                HDD
              </span>
              <span className="efv-mini-led-item">
                <span className={`efv-mini-led-dot efv-led-${towerLedState}`} />
                NET
              </span>
            </div>
          </div>

          <div className="efv-fan-housing" aria-hidden="true">
            <div className="efv-fan-ring">
              <div className={`efv-fan-rotor ${fanSpeedClass}`}>
                <span className="efv-fan-blade" />
                <span className="efv-fan-blade" />
                <span className="efv-fan-blade" />
                <span className="efv-fan-blade" />
              </div>
              <span className="efv-fan-hub" />
            </div>
          </div>
        </div>

        <div className="efv-meter-wrap">
          <div className="efv-meter-row">
            <span>CÓMPUTO</span>
            <span>{telemetry.telemetryLabel}</span>
          </div>
          <div
            className="efv-meter-track"
            aria-label={
              telemetry.isPoweredOn
                ? `Carga servidor ${telemetry.srvRps} de ${telemetry.effRps} RPS (${telemetry.loadPct}%)`
                : 'Servidor apagado'
            }
          >
            <div
              className={`efv-meter-fill ${fillClass}`}
              style={{ width: `${telemetry.isPoweredOn ? telemetry.loadPct : 0}%` }}
            />
          </div>
        </div>

        <div
          className="efv-power-oc-row"
          role="group"
          aria-label={`Energía y Overclock de ${unit.hostname}`}
        >
          <button
            type="button"
            className={`efv-action-btn ${
              telemetry.isPoweredOn ? 'efv-btn-pwr-on' : 'efv-btn-pwr-off'
            }`}
            disabled={!telemetry.canTogglePower}
            aria-pressed={telemetry.isPoweredOn}
            aria-label={
              telemetry.isPoweredOn
                ? `Apagar servidor ${unit.hostname}`
                : `Encender servidor ${unit.hostname}`
            }
            onClick={() => {
              setConfirmDeleteId(null);
              onDispatch({
                type: 'TOGGLE_SERVER_POWER',
                nodeId: unit.id,
              });
            }}
          >
            <span aria-hidden="true">⏻</span>
            <span>
              {unit.powerToggleCooldownRemaining > 0
                ? `${unit.powerToggleCooldownRemaining}t`
                : telemetry.isPoweredOn
                  ? 'ON'
                  : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            className={`efv-action-btn efv-btn-oc efv-btn-oc-${telemetry.effectiveOcTier}`}
            disabled={!telemetry.canCycleOverclock}
            aria-label={
              telemetry.ecoActive
                ? `Overclock bloqueado por Modo Eco en ${unit.hostname}`
                : `Cambiar Overclock de ${unit.hostname} (actual ${telemetry.ocShortLabel})`
            }
            onClick={() => {
              setConfirmDeleteId(null);
              onDispatch({
                type: 'SET_SERVER_OVERCLOCK',
                nodeId: unit.id,
                tier: telemetry.nextOcTier,
              });
            }}
          >
            <span>
              ⚡ OC · {telemetry.ecoActive ? 'ECO' : telemetry.ocShortLabel}
            </span>
          </button>
        </div>

        {renderActionDock('Mantener')}
      </div>
    );
  };

  return (
    <section
      className="efv-sheet"
      aria-label={`Vista frontal de ${unit.hostname}`}
    >
      <header className="efv-header">
        <div className="efv-header-left">
          <span className={`efv-type-badge ${headerMeta.badgeClass}`}>
            {headerBadgeLabel}
          </span>
          <span
            className="efv-power-pill"
            aria-label={`Consumo ${unitWatts} vatios`}
          >
            ⚡ {unitWatts}W
          </span>
          {peerUnits.length > 1 ? (
            <div
              className="efv-switcher"
              role="group"
              aria-label="Cambiar de equipo"
            >
              {peerUnits.map((peer, idx) => (
                <button
                  key={peer.id}
                  type="button"
                  className={`efv-switch-pill ${
                    peer.id === unit.id ? 'efv-switch-pill-active' : ''
                  }`}
                  aria-pressed={peer.id === unit.id}
                  onClick={() => onSelectHardware(peer.id)}
                >
                  {headerMeta.switchPrefix}
                  {idx + 1}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className="efv-close-btn"
          aria-label="Cerrar vista frontal"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      <div className="efv-stage">
        {renderFaceplate()}
        {(() => {
          const matchingDeliveries = gameState.pendingDeliveries.filter((d) => {
            const dSpec = HARDWARE_BY_ID[d.hardwareId];
            return (
              d.targetRackId === null &&
              dSpec.category === unit.category &&
              dSpec.mountType === spec.mountType
            );
          });
          if (matchingDeliveries.length === 0) return null;
          const engineerBusy =
            gameState.engineer.activeTask !== null ||
            gameState.engineer.lockoutRemainingTicks > 0;
          return (
            <div className="efv-pending-list" aria-label="Equipos en pedido">
              {matchingDeliveries.map((del) => {
                const delSpec = HARDWARE_BY_ID[del.hardwareId];
                const isAtDoor = del.status === 'DELIVERED_AT_DOOR';
                const isInstalling = del.status === 'INSTALLING';
                return (
                  <div
                    key={del.id}
                    className={`efv-pending-row ${
                      isAtDoor
                        ? 'efv-pending-row-door'
                        : isInstalling
                          ? 'efv-pending-row-inst'
                          : ''
                    }`}
                  >
                    <div className="efv-pending-meta">
                      <span aria-hidden="true">
                        {isInstalling ? '🔧' : '📦'}
                      </span>
                      <span className="efv-pending-name">{delSpec.name}</span>
                      {!isAtDoor ? (
                        <span className="efv-chip efv-chip-cool">
                          {isInstalling
                            ? `Instalando ${del.remainingInstallTicks}t`
                            : `En reparto... ${del.remainingTicks}t`}
                        </span>
                      ) : null}
                    </div>
                    {isAtDoor ? (
                      <button
                        type="button"
                        className="efv-door-btn"
                        disabled={engineerBusy}
                        onClick={() =>
                          onDispatch({
                            type: 'START_INSTALL_DELIVERY',
                            deliveryId: del.id,
                          })
                        }
                      >
                        {engineerBusy ? 'Ocupado' : 'Listo en puerta 🔧'}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </section>
  );
}
