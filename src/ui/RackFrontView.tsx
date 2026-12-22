import { useEffect, useState } from 'react';
import {
  COMPUTE_RESOURCE_CONFIG,
  ECONOMY_CONFIG,
  HARDWARE_BY_ID,
  MAINTENANCE_CONFIG,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { OverclockTier } from '../data/index.ts';
import {
  getDerivedModifiers,
  getEffectiveHardwarePrice,
  getEffectiveOverclockTier,
  getOverclockProfile,
  getThermalBand,
  isServerInEcoMode,
} from '../engine/index.ts';
import { getHardwarePowerWatts } from '../engine/modifiers.ts';
import type {
  ActiveIncident,
  GameAction,
  GameState,
  HardwareInstance,
  PendingDelivery,
  RackCabinetInstance,
} from '../engine/index.ts';
import { isServerHostDown } from './DebugTerminalModal.tsx';
import { formatMarketMultiplier } from './worldNewsHelpers.ts';
import './rackFrontView.css';

interface RackFrontViewProps {
  readonly gameState: GameState;
  readonly rack: RackCabinetInstance;
  readonly rackIndex: number;
  readonly onSelectRack: (rackId: string) => void;
  readonly onClose: () => void;
  readonly onOpenTech: () => void;
  readonly onOpenDebug?: (incidentId: string, unit: HardwareInstance) => void;
  readonly onDispatch: (action: GameAction) => void;
}

type PayloadBayItem =
  | {
      readonly kind: 'unit';
      readonly key: string;
      readonly spanU: number;
      readonly startU: number;
      readonly unit: HardwareInstance;
    }
  | {
      readonly kind: 'pending';
      readonly key: string;
      readonly spanU: number;
      readonly startU: number;
      readonly delivery: PendingDelivery;
    }
  | {
      readonly kind: 'empty';
      readonly key: string;
      readonly spanU: 1;
      readonly startU: number;
      readonly contiguousFreeU: number;
    };

export function findServerDiagnosticIncident(
  gameState: GameState,
  unit: HardwareInstance,
): ActiveIncident | null {
  if (unit.category !== 'compute') return null;
  const firstComputeId =
    gameState.hardware.find((h) => h.category === 'compute')?.id ?? null;
  return (
    gameState.activeIncidents.find(
      (inc) =>
        inc.rootCause !== null &&
        (inc.targetHardwareId === unit.id ||
          (inc.targetHardwareId === null && firstComputeId === unit.id)),
    ) ?? null
  );
}

export function countServerDiagnosticIncidents(
  gameState: GameState,
  unit: HardwareInstance,
): number {
  if (unit.category !== 'compute') return 0;
  const firstComputeId =
    gameState.hardware.find((h) => h.category === 'compute')?.id ?? null;
  return gameState.activeIncidents.filter(
    (inc) =>
      inc.rootCause !== null &&
      (inc.targetHardwareId === unit.id ||
        (inc.targetHardwareId === null && firstComputeId === unit.id)),
  ).length;
}

export function estimateUnitDisplayWatts(
  unit: HardwareInstance,
  gameState?: GameState,
): number {
  if (gameState) {
    if (gameState.room.isBreakerTripped) return 0;
    const modifiers = getDerivedModifiers(gameState.research.completedTechIds);
    const ecoActive =
      unit.category === 'compute' &&
      isServerInEcoMode(unit, gameState.room.ecoModeActive, gameState.racks);
    return Math.round(
      getHardwarePowerWatts(
        unit,
        modifiers,
        gameState.activeIncidents,
        ecoActive,
      ),
    );
  }
  if (
    !unit.isPoweredOn ||
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING' ||
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'POWER_OUTAGE' ||
    unit.status === 'REBOOTING' ||
    unit.status === 'THERMAL_SHUTDOWN'
  ) {
    return 0;
  }
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  if (spec.category === 'compute') {
    const ocPowerMult = getOverclockProfile(unit.overclockTier).powerMultiplier;
    const effectiveMaxWatts = spec.powerDrawWatts * ocPowerMult;
    const idleWatts = effectiveMaxWatts * POWER_CONFIG.serverIdlePowerRatio;
    const load = Math.max(0, Math.min(1, unit.cpuLoadRatio));
    return Math.round(idleWatts + (effectiveMaxWatts - idleWatts) * load);
  }
  if (spec.category === 'cooling' && unit.turboMode) {
    return Math.round(spec.powerDrawWatts * THERMAL_CONFIG.acTurboPowerMultiplier);
  }
  return Math.round(spec.powerDrawWatts);
}

export interface ComputeServerTelemetry {
  readonly isPoweredOn: boolean;
  readonly ecoActive: boolean;
  readonly effectiveOcTier: OverclockTier;
  readonly nextOcTier: OverclockTier;
  readonly ocShortLabel: '1.0x' | '+20%' | '+40%';
  readonly displayWatts: number;
  readonly effRps: number;
  readonly srvRps: number;
  readonly loadPct: number;
  readonly canTogglePower: boolean;
  readonly canCycleOverclock: boolean;
  readonly telemetryLabel: string;
}

export function getComputeServerTelemetry(
  unit: HardwareInstance,
  gameState: GameState,
  hasIncident: boolean,
): ComputeServerTelemetry {
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  const isPoweredOn = unit.isPoweredOn && unit.status !== 'OFFLINE_MANUAL';
  const ecoActive = isServerInEcoMode(
    unit,
    gameState.room.ecoModeActive,
    gameState.racks,
  );
  const effectiveOcTier = getEffectiveOverclockTier(unit, ecoActive);
  const nextOcTier: OverclockTier =
    effectiveOcTier === 0 ? 1 : effectiveOcTier === 1 ? 2 : 0;
  const ocShortLabel: '1.0x' | '+20%' | '+40%' =
    effectiveOcTier === 2 ? '+40%' : effectiveOcTier === 1 ? '+20%' : '1.0x';
  const displayWatts = estimateUnitDisplayWatts(unit, gameState);

  const nonConfigurableStatus =
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'REBOOTING';

  const canTogglePower =
    !nonConfigurableStatus &&
    unit.powerToggleCooldownRemaining === 0 &&
    (isPoweredOn || !gameState.room.isBreakerTripped);

  const canCycleOverclock =
    !nonConfigurableStatus &&
    isPoweredOn &&
    !ecoActive &&
    !gameState.room.isBreakerTripped;

  if (!isPoweredOn) {
    return {
      isPoweredOn: false,
      ecoActive,
      effectiveOcTier: 0,
      nextOcTier: 1,
      ocShortLabel: '1.0x',
      displayWatts: 0,
      effRps: 0,
      srvRps: 0,
      loadPct: 0,
      canTogglePower,
      canCycleOverclock: false,
      telemetryLabel: 'OFF · 0W',
    };
  }

  const nominalRps = spec.specs.kind === 'compute' ? spec.specs.nominalRps : 80;
  const modifiers = getDerivedModifiers(gameState.research.completedTechIds);
  const thermalBand = getThermalBand(
    gameState.room.temperatureC,
    gameState.room.thermalShutdownActive,
  );
  const ocRpsFactor = getOverclockProfile(effectiveOcTier).rpsMultiplier;
  const ecoRpsFactor = ecoActive ? POWER_CONFIG.ecoModeRpsMultiplier : 1.0;
  const maintenanceBoostFactor =
    unit.maintenanceBoostRemainingTicks > 0
      ? 1 + MAINTENANCE_CONFIG.computeEfficiencyBonusRatio
      : 1.0;
  const ramFactor =
    unit.ramUsedRatio >= COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio
      ? COMPUTE_RESOURCE_CONFIG.ramSwapThroughputMultiplier
      : 1.0;

  const hostRack =
    unit.rackId !== null
      ? gameState.racks.find((r) => r.id === unit.rackId)
      : undefined;
  const rackMissingTor = hostRack !== undefined && !hostRack.hasOperationalTor;

  const instantEffRps =
    gameState.room.isBreakerTripped || rackMissingTor
      ? 0
      : !hasIncident && unit.status === 'ONLINE'
        ? Math.round(
            nominalRps *
              ocRpsFactor *
              (1 - modifiers.serverCpuOverheadRatio) *
              ramFactor *
              thermalBand.performanceMultiplier *
              maintenanceBoostFactor *
              ecoRpsFactor,
          )
        : Math.round(
            unit.effectiveRps > 0 ? unit.effectiveRps : nominalRps * ocRpsFactor,
          );

  const effRps = Math.max(0, instantEffRps);
  const srvRps = Math.round(unit.servedRps);
  const loadPct =
    effRps > 0
      ? Math.max(0, Math.min(100, Math.round((unit.servedRps / effRps) * 100)))
      : Math.max(0, Math.min(100, Math.round(unit.cpuLoadRatio * 100)));

  return {
    isPoweredOn: true,
    ecoActive,
    effectiveOcTier,
    nextOcTier,
    ocShortLabel,
    displayWatts,
    effRps,
    srvRps,
    loadPct,
    canTogglePower,
    canCycleOverclock,
    telemetryLabel: `${srvRps}/${effRps} RPS · ${loadPct}% · ${displayWatts}W`,
  };
}

function getStatusLedClass(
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
  // Keep blind symptom tags when a server diagnostic incident is active (do not leak root cause)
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

function buildPayloadBays(
  payloadCapacityU: number,
  units: readonly HardwareInstance[],
  pending: readonly PendingDelivery[],
): readonly PayloadBayItem[] {
  const orderedUnits = [...units].sort((a, b) => {
    const rank = (u: HardwareInstance): number => {
      if (u.category === 'compute') return u.hardwareId === 'hw_rack_2u_ent' ? 0 : 1;
      return 2;
    };
    return rank(a) - rank(b);
  });

  const rawItems: Array<
    | { kind: 'unit'; spanU: number; unit: HardwareInstance }
    | { kind: 'pending'; spanU: number; delivery: PendingDelivery }
    | { kind: 'empty'; spanU: 1 }
  > = [];

  let used = 0;
  for (const unit of orderedUnits) {
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (used >= payloadCapacityU) break;
    const spanU = Math.max(1, Math.min(spec.rackUnits, payloadCapacityU - used));
    rawItems.push({ kind: 'unit', spanU, unit });
    used += spanU;
  }

  for (const delivery of pending) {
    const spec = HARDWARE_BY_ID[delivery.hardwareId];
    if (used >= payloadCapacityU) break;
    const spanU = Math.max(1, Math.min(spec.rackUnits, payloadCapacityU - used));
    rawItems.push({ kind: 'pending', spanU, delivery });
    used += spanU;
  }

  const emptyCount = Math.max(0, payloadCapacityU - used);
  for (let i = 0; i < emptyCount; i++) {
    rawItems.push({ kind: 'empty', spanU: 1 });
  }

  // Annotate startU (counting down from payloadCapacityU to 1) and contiguous empty run length
  const result: PayloadBayItem[] = [];
  let cursorTopU = payloadCapacityU;

  for (let idx = 0; idx < rawItems.length; idx++) {
    const item = rawItems[idx];
    const startU = cursorTopU;
    cursorTopU -= item.spanU;

    if (item.kind === 'unit') {
      result.push({
        kind: 'unit',
        key: item.unit.id,
        spanU: item.spanU,
        startU,
        unit: item.unit,
      });
    } else if (item.kind === 'pending') {
      result.push({
        kind: 'pending',
        key: item.delivery.id,
        spanU: item.spanU,
        startU,
        delivery: item.delivery,
      });
    } else {
      let run = 1;
      for (let prev = idx - 1; prev >= 0 && rawItems[prev].kind === 'empty'; prev--) {
        run++;
      }
      for (
        let next = idx + 1;
        next < rawItems.length && rawItems[next].kind === 'empty';
        next++
      ) {
        run++;
      }
      result.push({
        kind: 'empty',
        key: `empty_u${startU}`,
        spanU: 1,
        startU,
        contiguousFreeU: run,
      });
    }
  }

  return result;
}

export function RackFrontView({
  gameState,
  rack,
  rackIndex,
  onSelectRack,
  onClose,
  onOpenTech,
  onOpenDebug,
  onDispatch,
}: RackFrontViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);

  // Reset transient pickers & delete confirmation when switching racks
  useEffect(() => {
    setConfirmDeleteId(null);
    setOpenPickerKey(null);
  }, [rack.id]);

  // Auto-cancel 2-tap delete confirmation after 4 seconds to avoid stale armed buttons
  useEffect(() => {
    if (confirmDeleteId === null) return;
    const timer = window.setTimeout(() => {
      setConfirmDeleteId(null);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const rackUnits = gameState.hardware.filter((u) => u.rackId === rack.id);
  const rackPending = gameState.pendingDeliveries.filter(
    (d) => d.targetRackId === rack.id,
  );

  const torUnit =
    rackUnits.find(
      (u) => HARDWARE_BY_ID[u.hardwareId].mountType === 'rack_tor',
    ) ?? null;
  const torPending =
    rackPending.find(
      (d) => HARDWARE_BY_ID[d.hardwareId].mountType === 'rack_tor',
    ) ?? null;

  const payloadUnits = rackUnits.filter(
    (u) => HARDWARE_BY_ID[u.hardwareId].mountType !== 'rack_tor',
  );
  const payloadPending = rackPending.filter(
    (d) => HARDWARE_BY_ID[d.hardwareId].mountType !== 'rack_tor',
  );

  const totalRackWatts = Math.round(
    RACK_CABINETS_BY_ID[rack.cabinetId].powerDrawWatts +
      rackUnits.reduce(
        (sum, u) => sum + estimateUnitDisplayWatts(u, gameState),
        0,
      ),
  );

  const payloadBays = buildPayloadBays(
    rack.payloadCapacityU,
    payloadUnits,
    payloadPending,
  );

  const torBasicSpec = HARDWARE_BY_ID.hw_switch_basic;
  const torGigabitSpec = HARDWARE_BY_ID.hw_switch_gigabit;
  const isGigabitUnlocked =
    torGigabitSpec.requiredTechId === null ||
    gameState.research.completedTechIds.includes(torGigabitSpec.requiredTechId);

  const server1uSpec = HARDWARE_BY_ID.hw_rack_1u;
  const server2uSpec = HARDWARE_BY_ID.hw_rack_2u_ent;
  const rackUps2uSpec = HARDWARE_BY_ID.hw_ups_basic;
  const is2uUnlocked =
    server2uSpec.requiredTechId === null ||
    gameState.research.completedTechIds.includes(server2uSpec.requiredTechId);

  const handleDeleteTap = (unitId: string): void => {
    setOpenPickerKey(null);
    if (confirmDeleteId === unitId) {
      setConfirmDeleteId(null);
      onDispatch({ type: 'SELL_HARDWARE', instanceId: unitId });
    } else {
      setConfirmDeleteId(unitId);
    }
  };

  const renderUnitActions = (
    unit: HardwareInstance,
    computeTelemetry?: ComputeServerTelemetry,
  ) => {
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    const refund = Math.round(
      spec.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
    );
    const diagnosticIncident = findServerDiagnosticIncident(gameState, unit);
    const hasIncident =
      diagnosticIncident !== null ||
      gameState.activeIncidents.some((inc) => inc.targetHardwareId === unit.id);
    const isBusy =
      gameState.engineer.activeTask?.targetHardwareId === unit.id ||
      unit.status === 'INSTALLING';
    const onCooldown = unit.maintenanceCooldownRemaining > 0 && !hasIncident;
    const isArmedDelete = confirmDeleteId === unit.id;
    const isCompute = computeTelemetry !== undefined;

    return (
      <div
        className={`rfv-unit-actions ${
          diagnosticIncident !== null ? 'rfv-unit-actions-debug' : ''
        } ${isCompute ? 'rfv-unit-actions-compute' : ''}`}
      >
        {isCompute ? (
          <>
            <button
              type="button"
              className={`rfv-act-btn ${
                computeTelemetry.isPoweredOn
                  ? 'rfv-act-pwr-on'
                  : 'rfv-act-pwr-off'
              }`}
              disabled={!computeTelemetry.canTogglePower}
              aria-pressed={computeTelemetry.isPoweredOn}
              aria-label={
                computeTelemetry.isPoweredOn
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
              <span className="rfv-act-mini">
                {unit.powerToggleCooldownRemaining > 0
                  ? `${unit.powerToggleCooldownRemaining}t`
                  : computeTelemetry.isPoweredOn
                    ? 'ON'
                    : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              className={`rfv-act-btn rfv-act-oc rfv-act-oc-${computeTelemetry.effectiveOcTier}`}
              disabled={!computeTelemetry.canCycleOverclock}
              aria-label={
                computeTelemetry.ecoActive
                  ? `Overclock bloqueado por Modo Eco en ${unit.hostname}`
                  : `Cambiar Overclock de ${unit.hostname} (actual ${computeTelemetry.ocShortLabel})`
              }
              onClick={() => {
                setConfirmDeleteId(null);
                onDispatch({
                  type: 'SET_SERVER_OVERCLOCK',
                  nodeId: unit.id,
                  tier: computeTelemetry.nextOcTier,
                });
              }}
            >
              <span className="rfv-act-oc-top">⚡OC</span>
              <span className="rfv-act-mini">
                {computeTelemetry.ecoActive
                  ? 'ECO'
                  : computeTelemetry.ocShortLabel}
              </span>
            </button>
          </>
        ) : null}

        {diagnosticIncident !== null && onOpenDebug ? (
          <button
            type="button"
            className="rfv-act-btn rfv-act-debug"
            aria-label={`Abrir terminal de diagnóstico en ${unit.hostname}`}
            onClick={() => {
              setConfirmDeleteId(null);
              onOpenDebug(diagnosticIncident.id, unit);
            }}
          >
            <span className="rfv-debug-label">&gt;_ Debug</span>
          </button>
        ) : null}

        {diagnosticIncident !== null ? null : unit.status === 'AWAITING_INSTALL' ? (
          <button
            type="button"
            className="rfv-act-btn rfv-act-install"
            aria-label={`Instalar ${unit.hostname}`}
            onClick={() => {
              setConfirmDeleteId(null);
              onDispatch({ type: 'INSTALL_HARDWARE', instanceId: unit.id });
            }}
          >
            <span aria-hidden="true">⚡</span>
            <span className="rfv-act-mini">Inst.</span>
          </button>
        ) : (
          <button
            type="button"
            className={`rfv-act-btn ${
              hasIncident
                ? 'rfv-act-alert'
                : onCooldown
                  ? 'rfv-act-cd'
                  : 'rfv-act-maintain'
            }`}
            disabled={onCooldown}
            aria-label={
              hasIncident
                ? `Reparar incidente en ${unit.hostname}`
                : onCooldown
                  ? `Cooldown ${unit.maintenanceCooldownRemaining} ticks en ${unit.hostname}`
                  : `Mantener ${unit.hostname}`
            }
            onClick={() => {
              setConfirmDeleteId(null);
              onDispatch({
                type: 'SMART_MAINTAIN',
                target: { kind: 'hardware', instanceId: unit.id },
              });
            }}
          >
            <span aria-hidden="true">🔧</span>
            {onCooldown ? (
              <span className="rfv-act-mini">
                {unit.maintenanceCooldownRemaining}t
              </span>
            ) : hasIncident ? (
              <span className="rfv-act-mini">FIX</span>
            ) : null}
          </button>
        )}

        <button
          type="button"
          className={`rfv-act-btn ${
            isArmedDelete ? 'rfv-act-delete-confirm' : 'rfv-act-delete'
          }`}
          disabled={isBusy}
          aria-label={
            isArmedDelete
              ? `Confirmar retirar ${unit.hostname} (+$${refund})`
              : `Retirar ${unit.hostname}`
          }
          onClick={() => handleDeleteTap(unit.id)}
        >
          {isArmedDelete ? (
            <span className="rfv-confirm-text">✓+${refund}</span>
          ) : (
            <span aria-hidden="true">🗑</span>
          )}
        </button>
      </div>
    );
  };

  const renderTorBay = () => {
    if (torUnit) {
      const torSpec = HARDWARE_BY_ID[torUnit.hardwareId];
      const torMaxRps =
        torSpec.specs.kind === 'network' ? torSpec.specs.maxRps : 120;
      const torWatts = estimateUnitDisplayWatts(torUnit, gameState);
      const isGbE = torUnit.hardwareId === 'hw_switch_gigabit';
      const hasIncident = gameState.activeIncidents.some(
        (inc) => inc.targetHardwareId === torUnit.id,
      );
      const ledState = getStatusLedClass(torUnit, hasIncident);
      const statusTag = getShortStatusTag(torUnit, hasIncident);
      const portCount = isGbE ? 10 : 6;

      return (
        <div
          className={`rfv-bay rfv-bay-1u rfv-faceplate rfv-face-tor ${
            hasIncident ? 'rfv-face-incident' : ''
          }`}
        >
          <div className="rfv-ear rfv-ear-left" aria-hidden="true">
            <span className="rfv-screw" />
            <span className="rfv-screw" />
          </div>

          <div className="rfv-face-body">
            <div className="rfv-tor-top-row">
              <span
                className={`rfv-led rfv-led-${ledState}`}
                aria-hidden="true"
              />
              <span className="rfv-unit-name">
                {isGbE ? 'ToR GbE' : 'ToR FE'}
              </span>
              <span className="rfv-chip rfv-chip-net">
                {torMaxRps} RPS · {torWatts}W
              </span>
              {statusTag ? (
                <span className="rfv-chip rfv-chip-alert">{statusTag}</span>
              ) : null}
            </div>

            <div className="rfv-eth-ports" aria-hidden="true">
              {Array.from({ length: portCount }).map((_, idx) => (
                <span key={idx} className="rfv-rj45">
                  <span
                    className={`rfv-port-led rfv-port-led-${ledState}`}
                    style={{ animationDelay: `${(idx % 5) * 180}ms` }}
                  />
                </span>
              ))}
            </div>
          </div>

          {renderUnitActions(torUnit)}

          <div className="rfv-ear rfv-ear-right" aria-hidden="true">
            <span className="rfv-screw" />
            <span className="rfv-screw" />
          </div>
        </div>
      );
    }

    if (torPending) {
      const torLabel =
        HARDWARE_BY_ID[torPending.hardwareId].id === 'hw_switch_gigabit'
          ? 'Switch ToR GbE'
          : 'Switch ToR FE';
      return renderPendingBay(torPending, 1, torLabel, torPending.id);
    }

    const torPickerOpen = openPickerKey === 'tor';
    return (
      <div className="rfv-empty-wrap">
        <div className="rfv-bay rfv-bay-1u rfv-bay-empty rfv-bay-empty-tor">
          <div className="rfv-empty-info">
            <span className="rfv-empty-tag rfv-empty-tag-warn">
              ⚠ Red 1U vacía
            </span>
          </div>
          <button
            type="button"
            className={`rfv-install-btn rfv-install-btn-tor ${
              torPickerOpen ? 'rfv-install-btn-open' : ''
            }`}
            aria-expanded={torPickerOpen}
            onClick={() => {
              setConfirmDeleteId(null);
              setOpenPickerKey(torPickerOpen ? null : 'tor');
            }}
          >
            {torPickerOpen ? '✕' : '+ Instalar ToR'}
          </button>
        </div>

        {torPickerOpen ? (() => {
          const hwMarket = formatMarketMultiplier(
            gameState.activeWorldEvent.hardwarePriceMultiplier,
          );
          const hasPriceShift = hwMarket.signedPercent !== 0;
          const torBasicCost = getEffectiveHardwarePrice(
            torBasicSpec.purchaseCost,
            gameState.activeWorldEvent,
          );
          const torGigabitCost = getEffectiveHardwarePrice(
            torGigabitSpec.purchaseCost,
            gameState.activeWorldEvent,
          );
          return (
          <div
            className="rfv-quick-picker"
            role="group"
            aria-label="Seleccionar Switch ToR"
          >
            {hasPriceShift ? (
              <div className={`rfv-pick-news-banner rfv-pick-news-${hwMarket.tone}`}>
                📰 Mercado hardware {hwMarket.percentText}
              </div>
            ) : null}
            <button
              type="button"
              className="rfv-pick-option"
              disabled={gameState.money < torBasicCost}
              onClick={() => {
                setOpenPickerKey(null);
                onDispatch({
                  type: 'BUY_HARDWARE',
                  hardwareId: 'hw_switch_basic',
                  rackId: rack.id,
                });
              }}
            >
              <span className="rfv-pick-name">ToR FE 1U</span>
              <span className="rfv-pick-meta">
                {hasPriceShift ? (
                  <s className="rfv-price-strike">${torBasicSpec.purchaseCost}</s>
                ) : null}{' '}
                ${torBasicCost} · {torBasicSpec.powerDrawWatts}W
              </span>
            </button>

            {isGigabitUnlocked ? (
              <button
                type="button"
                className="rfv-pick-option rfv-pick-option-net"
                disabled={gameState.money < torGigabitCost}
                onClick={() => {
                  setOpenPickerKey(null);
                  onDispatch({
                    type: 'BUY_HARDWARE',
                    hardwareId: 'hw_switch_gigabit',
                    rackId: rack.id,
                  });
                }}
              >
                <span className="rfv-pick-name">ToR GbE 1U</span>
                <span className="rfv-pick-meta">
                  {hasPriceShift ? (
                    <s className="rfv-price-strike">${torGigabitSpec.purchaseCost}</s>
                  ) : null}{' '}
                  ${torGigabitCost} · {torGigabitSpec.powerDrawWatts}W
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="rfv-pick-option rfv-pick-option-locked"
                onClick={() => {
                  setOpenPickerKey(null);
                  onOpenTech();
                }}
              >
                <span className="rfv-pick-name">🔒 ToR GbE</span>
                <span className="rfv-pick-meta">Ver I+D</span>
              </button>
            )}
          </div>
          );
        })() : null}
      </div>
    );
  };

  const renderPendingBay = (
    delivery: PendingDelivery,
    spanU: number,
    label: string,
    key: string,
  ) => {
    const is2u = spanU >= 2;
    const isAtDoor = delivery.status === 'DELIVERED_AT_DOOR';
    const isInstalling = delivery.status === 'INSTALLING';
    const engineerBusy =
      gameState.engineer.activeTask !== null ||
      gameState.engineer.lockoutRemainingTicks > 0;
    const installPct = isInstalling
      ? Math.max(
          8,
          Math.min(
            100,
            Math.round(
              ((delivery.totalInstallTicks - delivery.remainingInstallTicks) /
                Math.max(1, delivery.totalInstallTicks)) *
                100,
            ),
          ),
        )
      : 0;

    return (
      <div
        key={key}
        className={`rfv-bay ${is2u ? 'rfv-bay-2u' : 'rfv-bay-1u'} rfv-bay-pending ${
          isAtDoor
            ? 'rfv-bay-pending-door'
            : isInstalling
              ? 'rfv-bay-pending-installing'
              : ''
        }`}
      >
        <div className="rfv-pending-body">
          <span className="rfv-pending-icon" aria-hidden="true">
            {isInstalling ? '🔧' : '📦'}
          </span>
          <div className="rfv-pending-info">
            <span className="rfv-pending-label">{label}</span>
            {isInstalling ? (
              <div className="rfv-pending-progress-wrap">
                <div className="rfv-pending-progress-track" aria-hidden="true">
                  <div
                    className="rfv-pending-progress-fill"
                    style={{ width: `${installPct}%` }}
                  />
                </div>
                <span className="rfv-chip rfv-chip-installing">
                  Instalando · {delivery.remainingInstallTicks}t
                </span>
              </div>
            ) : !isAtDoor ? (
              <span className="rfv-chip rfv-chip-pending">
                En reparto... {delivery.remainingTicks}t
              </span>
            ) : null}
          </div>
        </div>

        {isAtDoor ? (
          <button
            type="button"
            className="rfv-door-install-btn"
            disabled={engineerBusy}
            aria-label={`Enviar DevOps a instalar ${label}`}
            onClick={() => {
              setConfirmDeleteId(null);
              onDispatch({
                type: 'START_INSTALL_DELIVERY',
                deliveryId: delivery.id,
              });
            }}
          >
            {engineerBusy ? 'DevOps ocupado' : 'Listo en puerta 🔧'}
          </button>
        ) : null}
      </div>
    );
  };

  const renderPayloadBay = (bay: PayloadBayItem) => {
    if (bay.kind === 'pending') {
      const spec = HARDWARE_BY_ID[bay.delivery.hardwareId];
      const label =
        spec.category === 'power' ? 'SAI 2U' : `Srv ${spec.rackUnits}U`;
      return renderPendingBay(bay.delivery, bay.spanU, label, bay.key);
    }

    if (bay.kind === 'empty') {
      const pickerOpen = openPickerKey === bay.key;
      const canFit2u = bay.contiguousFreeU >= 2 && rack.payloadFreeU >= 2;
      return (
        <div key={bay.key} className="rfv-empty-wrap">
          <div className="rfv-bay rfv-bay-1u rfv-bay-empty">
            <div className="rfv-empty-info">
              <span className="rfv-empty-tag">U{bay.startU} · Libre</span>
            </div>
            <button
              type="button"
              className={`rfv-install-btn ${
                pickerOpen ? 'rfv-install-btn-open' : ''
              }`}
              aria-expanded={pickerOpen}
              onClick={() => {
                setConfirmDeleteId(null);
                setOpenPickerKey(pickerOpen ? null : bay.key);
              }}
            >
              {pickerOpen ? '✕' : '+ Instalar'}
            </button>
          </div>

          {pickerOpen ? (() => {
            const hwMarket = formatMarketMultiplier(
              gameState.activeWorldEvent.hardwarePriceMultiplier,
            );
            const hasPriceShift = hwMarket.signedPercent !== 0;
            const server1uCost = getEffectiveHardwarePrice(
              server1uSpec.purchaseCost,
              gameState.activeWorldEvent,
            );
            const server2uCost = getEffectiveHardwarePrice(
              server2uSpec.purchaseCost,
              gameState.activeWorldEvent,
            );
            const bladeSpec = HARDWARE_BY_ID.hw_blade_hypervisor;
            const isBladeUnlocked =
              bladeSpec.requiredTechId === null ||
              gameState.research.completedTechIds.includes(
                bladeSpec.requiredTechId,
              );
            const bladeCost = getEffectiveHardwarePrice(
              bladeSpec.purchaseCost,
              gameState.activeWorldEvent,
            );
            const rackUps2uCost = getEffectiveHardwarePrice(
              rackUps2uSpec.purchaseCost,
              gameState.activeWorldEvent,
            );
            return (
            <div
              className="rfv-quick-picker"
              role="group"
              aria-label={`Instalar equipo en bahía U${bay.startU}`}
            >
              {hasPriceShift ? (
                <div className={`rfv-pick-news-banner rfv-pick-news-${hwMarket.tone}`}>
                  📰 Mercado hardware {hwMarket.percentText}
                </div>
              ) : null}
              <button
                type="button"
                className="rfv-pick-option"
                disabled={
                  rack.payloadFreeU < server1uSpec.rackUnits ||
                  gameState.money < server1uCost
                }
                onClick={() => {
                  setOpenPickerKey(null);
                  onDispatch({
                    type: 'BUY_SERVER',
                    hardwareId: 'hw_rack_1u',
                    rackId: rack.id,
                  });
                }}
              >
                <span className="rfv-pick-name">Srv 1U</span>
                <span className="rfv-pick-meta">
                  {hasPriceShift ? (
                    <s className="rfv-price-strike">${server1uSpec.purchaseCost}</s>
                  ) : null}{' '}
                  ${server1uCost} · {server1uSpec.powerDrawWatts}W
                </span>
              </button>

              {canFit2u ? (
                is2uUnlocked ? (
                  <button
                    type="button"
                    className="rfv-pick-option rfv-pick-option-ent"
                    disabled={gameState.money < server2uCost}
                    onClick={() => {
                      setOpenPickerKey(null);
                      onDispatch({
                        type: 'BUY_SERVER',
                        hardwareId: 'hw_rack_2u_ent',
                        rackId: rack.id,
                      });
                    }}
                  >
                    <span className="rfv-pick-name">Srv 2U</span>
                    <span className="rfv-pick-meta">
                      {hasPriceShift ? (
                        <s className="rfv-price-strike">${server2uSpec.purchaseCost}</s>
                      ) : null}{' '}
                      ${server2uCost} · {server2uSpec.powerDrawWatts}W
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rfv-pick-option rfv-pick-option-locked"
                    onClick={() => {
                      setOpenPickerKey(null);
                      onOpenTech();
                    }}
                  >
                    <span className="rfv-pick-name">🔒 Srv 2U</span>
                    <span className="rfv-pick-meta">
                      ${server2uCost} · I+D
                    </span>
                  </button>
                )
              ) : null}

              {canFit2u && isBladeUnlocked ? (
                <button
                  type="button"
                  className="rfv-pick-option rfv-pick-option-ent"
                  disabled={gameState.money < bladeCost}
                  onClick={() => {
                    setOpenPickerKey(null);
                    onDispatch({
                      type: 'BUY_SERVER',
                      hardwareId: 'hw_blade_hypervisor',
                      rackId: rack.id,
                    });
                  }}
                >
                  <span className="rfv-pick-name">Blade 2U</span>
                  <span className="rfv-pick-meta">
                    {hasPriceShift ? (
                      <s className="rfv-price-strike">${bladeSpec.purchaseCost}</s>
                    ) : null}{' '}
                    ${bladeCost} · {bladeSpec.powerDrawWatts}W
                  </span>
                </button>
              ) : null}

              {canFit2u ? (
                <button
                  type="button"
                  className="rfv-pick-option rfv-pick-option-ups"
                  disabled={gameState.money < rackUps2uCost}
                  onClick={() => {
                    setOpenPickerKey(null);
                    onDispatch({
                      type: 'BUY_HARDWARE',
                      hardwareId: 'hw_ups_basic',
                      rackId: rack.id,
                    });
                  }}
                >
                  <span className="rfv-pick-name">SAI 2U</span>
                  <span className="rfv-pick-meta">
                    {hasPriceShift ? (
                      <s className="rfv-price-strike">${rackUps2uSpec.purchaseCost}</s>
                    ) : null}{' '}
                    ${rackUps2uCost} · {rackUps2uSpec.powerDrawWatts}W
                  </span>
                </button>
              ) : null}
            </div>
            );
          })() : null}
        </div>
      );
    }

    // Installed payload hardware (Server 1U, Server 2U Enterprise, Blade 2U, or Rack UPS 2U)
    const { unit, spanU } = bay;
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    const diagnosticIncident = findServerDiagnosticIncident(gameState, unit);
    const diagnosticCount = countServerDiagnosticIncidents(gameState, unit);
    const hasIncident =
      diagnosticIncident !== null ||
      gameState.activeIncidents.some((inc) => inc.targetHardwareId === unit.id);
    const ledState = getStatusLedClass(unit, hasIncident);
    const statusTag = getShortStatusTag(unit, hasIncident, diagnosticIncident);
    const unitWatts = estimateUnitDisplayWatts(unit, gameState);

    // 2U Rackmount UPS faceplate (Real battery telemetry from room.upsBatteryPercent)
    if (unit.category === 'power') {
      const backupWatts =
        spec.specs.kind === 'power' ? spec.specs.backupCapacityWatts : 2000;
      const isUpsOffline =
        !unit.isPoweredOn ||
        unit.status === 'OFFLINE_MANUAL' ||
        unit.status === 'OFFLINE_BROKEN' ||
        unit.status === 'OFFLINE_FAULT' ||
        unit.status === 'AWAITING_INSTALL';
      const chargePct = isUpsOffline
        ? 0
        : Math.max(0, Math.min(100, Math.round(gameState.room.upsBatteryPercent)));
      const filledSegments = Math.round((chargePct / 100) * 5);

      return (
        <div
          key={bay.key}
          className={`rfv-bay rfv-bay-2u rfv-faceplate rfv-face-ups ${
            hasIncident ? 'rfv-face-incident' : ''
          }`}
        >
          <div className="rfv-ear rfv-ear-left" aria-hidden="true">
            <span className="rfv-screw" />
            <span className="rfv-screw" />
            <span className="rfv-screw" />
          </div>

          <div className="rfv-face-body rfv-ups-body">
            <div className="rfv-ups-top-row">
              <span
                className={`rfv-led rfv-led-${ledState}`}
                aria-hidden="true"
              />
              <span className="rfv-unit-name">SAI 2U · {unit.hostname}</span>
              {statusTag ? (
                <span className="rfv-chip rfv-chip-alert">{statusTag}</span>
              ) : (
                <span className="rfv-chip rfv-chip-ups">⚡ {unitWatts}W</span>
              )}
            </div>

            <div className="rfv-ups-front-visual">
              <div className="rfv-ups-lcd" aria-label={`Carga SAI ${chargePct}%`}>
                <span className="rfv-ups-bolt" aria-hidden="true">
                  ⚡
                </span>
                <div className="rfv-ups-lcd-data">
                  <span className="rfv-ups-lcd-pct">
                    {chargePct}% · {backupWatts}W
                  </span>
                  <div className="rfv-ups-segments" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((seg) => (
                      <span
                        key={seg}
                        className={`rfv-ups-seg ${
                          seg < filledSegments
                            ? hasIncident || chargePct < 35
                              ? 'rfv-ups-seg-warn'
                              : 'rfv-ups-seg-on'
                            : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="rfv-ups-vents" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>

          {renderUnitActions(unit)}

          <div className="rfv-ear rfv-ear-right" aria-hidden="true">
            <span className="rfv-screw" />
            <span className="rfv-screw" />
            <span className="rfv-screw" />
          </div>
        </div>
      );
    }

    // Compute Server 1U or 2U Enterprise faceplate
    const is2u = spanU >= 2;
    const telemetry = getComputeServerTelemetry(unit, gameState, hasIncident);
    const computeLedState = !telemetry.isPoweredOn ? 'off' : ledState;
    const loadTone =
      hasIncident || computeLedState === 'err'
        ? 'err'
        : telemetry.effectiveOcTier === 2
          ? 'oc2'
          : telemetry.effectiveOcTier === 1 || telemetry.loadPct >= 88
            ? 'warn'
            : is2u
              ? 'ent'
              : 'ok';
    const chipClass = !telemetry.isPoweredOn
      ? 'rfv-chip-off'
      : telemetry.effectiveOcTier === 2
        ? 'rfv-chip-oc-2'
        : telemetry.effectiveOcTier === 1
          ? 'rfv-chip-oc-1'
          : is2u
            ? 'rfv-chip-ent'
            : '';

    return (
      <div
        key={bay.key}
        className={`rfv-bay ${is2u ? 'rfv-bay-2u' : 'rfv-bay-1u'} rfv-faceplate rfv-face-compute ${
          is2u ? 'rfv-face-srv2u' : 'rfv-face-srv1u'
        } ${!telemetry.isPoweredOn ? 'rfv-face-powered-off' : ''} ${
          telemetry.effectiveOcTier > 0
            ? `rfv-face-oc-${telemetry.effectiveOcTier}`
            : ''
        } ${hasIncident ? 'rfv-face-incident' : ''} ${
          diagnosticIncident !== null ? 'rfv-face-debug' : ''
        }`}
      >
        <div className="rfv-ear rfv-ear-left" aria-hidden="true">
          <span className="rfv-screw" />
          <span className="rfv-screw" />
          {is2u ? <span className="rfv-screw" /> : null}
        </div>

        <div className="rfv-face-body">
          <div className="rfv-srv-header">
            <span
              className={`rfv-led rfv-led-${computeLedState}`}
              aria-hidden="true"
            />
            <span className="rfv-unit-name">{unit.hostname}</span>
            <span className={`rfv-chip ${chipClass}`}>
              {telemetry.telemetryLabel}
            </span>
            {diagnosticCount >= 2 ? (
              <span
                className="rfv-chip rfv-chip-multi-fault"
                aria-label={`${diagnosticCount} fallos activos en ${unit.hostname}`}
              >
                ⚠ {diagnosticCount} fallos
              </span>
            ) : null}
            {statusTag && telemetry.isPoweredOn ? (
              <span className="rfv-chip rfv-chip-alert">{statusTag}</span>
            ) : null}
          </div>

          <div
            className={`rfv-srv-hardware-row ${is2u ? 'rfv-srv-hardware-row-2u' : ''}`}
            aria-hidden="true"
          >
            <div className={`rfv-drive-bays ${is2u ? 'rfv-drive-bays-2u' : ''}`}>
              {Array.from({ length: is2u ? 6 : 3 }).map((_, idx) => (
                <span key={idx} className="rfv-drive-caddy">
                  <span
                    className={`rfv-drive-led rfv-drive-led-${computeLedState}`}
                    style={{ animationDelay: `${idx * 240}ms` }}
                  />
                </span>
              ))}
            </div>
            <div className={`rfv-vent-grille ${is2u ? 'rfv-vent-grille-2u' : ''}`}>
              <span />
              <span />
              <span />
              {is2u ? (
                <>
                  <span />
                  <span />
                </>
              ) : null}
            </div>
          </div>

          <div
            className="rfv-load-track"
            aria-label={
              telemetry.isPoweredOn
                ? `Carga ${telemetry.srvRps} de ${telemetry.effRps} RPS (${telemetry.loadPct}%)`
                : 'Servidor apagado'
            }
          >
            <div
              className={`rfv-load-fill rfv-load-fill-${loadTone}`}
              style={{ width: `${telemetry.isPoweredOn ? telemetry.loadPct : 0}%` }}
            />
          </div>
        </div>

        {renderUnitActions(unit, telemetry)}

        <div className="rfv-ear rfv-ear-right" aria-hidden="true">
          <span className="rfv-screw" />
          <span className="rfv-screw" />
          {is2u ? <span className="rfv-screw" /> : null}
        </div>
      </div>
    );
  };

  const rackShortLabel = `R${rackIndex + 1} · ${rack.totalU}U`;
  const hasMultipleRacks = gameState.racks.length > 1;
  const ecoEffective = rack.ecoModeActive || gameState.room.ecoModeActive;

  return (
    <section
      className="rfv-sheet"
      aria-label={`Vista frontal del Armario ${rackShortLabel}`}
    >
      {/* Fixed compact header: Name (R1 · 5U), Total Power (⚡ 473W), Eco Rack, Switcher, Close (✕) */}
      <header className="rfv-header">
        <div className="rfv-header-left">
          <span className="rfv-rack-badge">{rackShortLabel}</span>
          <span className="rfv-power-pill" aria-label={`Consumo total ${totalRackWatts} vatios`}>
            ⚡ {totalRackWatts}W
          </span>
          <button
            type="button"
            className={`rfv-eco-rack-btn ${ecoEffective ? 'rfv-eco-rack-btn-on' : ''}`}
            aria-pressed={rack.ecoModeActive}
            aria-label={
              rack.ecoModeActive
                ? `Desactivar Modo Eco en ${rack.name}`
                : `Activar Modo Eco en ${rack.name}`
            }
            onClick={() =>
              onDispatch({
                type: 'TOGGLE_ECO_MODE',
                rackId: rack.id,
              })
            }
          >
            🌿 Eco Rack
          </button>
          {hasMultipleRacks ? (
            <div
              className="rfv-rack-switcher"
              role="group"
              aria-label="Cambiar de armario"
            >
              {gameState.racks.map((r, idx) => (
                <button
                  key={r.id}
                  type="button"
                  className={`rfv-rack-pill ${
                    r.id === rack.id ? 'rfv-rack-pill-active' : ''
                  }`}
                  aria-pressed={r.id === rack.id}
                  onClick={() => onSelectRack(r.id)}
                >
                  R{idx + 1}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className="rfv-close-btn"
          aria-label="Cerrar vista frontal"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      {/* Scrollable 5U Rack Chassis Front Elevation */}
      <div className="rfv-chassis-scroll">
        <div className="rfv-chassis">
          {/* Left vertical mounting rail with screw holes */}
          <div className="rfv-rail rfv-rail-left" aria-hidden="true">
            <span className="rfv-rail-label">ToR</span>
            <span className="rfv-rail-label">4U</span>
            <span className="rfv-rail-label">3U</span>
            <span className="rfv-rail-label">2U</span>
            <span className="rfv-rail-label">1U</span>
          </div>

          {/* 5U Stacked Bays (1U ToR Top + 4U Payload Below) */}
          <div className="rfv-stack">
            <div className="rfv-zone-tor">{renderTorBay()}</div>

            <div className="rfv-zone-divider" aria-hidden="true">
              <span className="rfv-zone-divider-line" />
              <span className="rfv-zone-divider-tag">
                {rack.payloadUsedU}/{rack.payloadCapacityU}U EQUIPOS
              </span>
              <span className="rfv-zone-divider-line" />
            </div>

            <div className="rfv-zone-payload">
              {payloadBays.map((bay) => renderPayloadBay(bay))}
            </div>
          </div>

          {/* Right vertical mounting rail */}
          <div className="rfv-rail rfv-rail-right" aria-hidden="true">
            <span className="rfv-rail-hole" />
            <span className="rfv-rail-hole" />
            <span className="rfv-rail-hole" />
            <span className="rfv-rail-hole" />
            <span className="rfv-rail-hole" />
          </div>
        </div>
      </div>
    </section>
  );
}
