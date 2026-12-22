import type { OverclockTier } from '../data/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import type {
  AudioAmbienceTelemetry,
  PlaySfxOptions,
  SoundEffectId,
} from './types.ts';

export interface AudioTrigger {
  readonly id: SoundEffectId;
  readonly options?: PlaySfxOptions;
}

/**
 * Extracts continuous ambience telemetry from a pure GameState snapshot.
 */
export function extractAudioAmbienceTelemetry(
  state: GameState,
  isAutoPaused = false,
): AudioAmbienceTelemetry {
  let poweredComputeCount = 0;
  let cpuLoadSum = 0;
  let maxOverclockTier: OverclockTier = 0;
  let acTurboActive = false;

  for (const unit of state.hardware) {
    if (unit.category === 'compute') {
      const running =
        unit.isPoweredOn &&
        unit.status !== 'OFFLINE_MANUAL' &&
        unit.status !== 'OFFLINE_BROKEN' &&
        unit.status !== 'OFFLINE_FAULT' &&
        unit.status !== 'POWER_OUTAGE' &&
        unit.status !== 'THERMAL_SHUTDOWN';
      if (running) {
        poweredComputeCount++;
        cpuLoadSum += unit.cpuLoadRatio;
        if (unit.overclockTier > maxOverclockTier) {
          maxOverclockTier = unit.overclockTier;
        }
      }
    } else if (unit.category === 'cooling') {
      if (unit.isPoweredOn && unit.turboMode && unit.status !== 'POWER_OUTAGE') {
        acTurboActive = true;
      }
    }
  }

  return {
    poweredComputeCount,
    avgCpuLoadRatio:
      poweredComputeCount > 0 ? cpuLoadSum / poweredComputeCount : 0,
    temperatureC: state.room.temperatureC,
    acTurboActive,
    maxOverclockTier,
    powerOverloadActive: state.room.powerOverloadActive,
    isBreakerTripped: state.room.isBreakerTripped,
    isPaused: isAutoPaused || state.status !== 'running' || state.speed === 0,
    activeIncidentCount: state.activeIncidents.length,
  };
}

/**
 * Pure diff helper detecting procedural SFX events between consecutive GameState ticks.
 */
export function detectStateTransitionAudio(
  prev: GameState | null,
  next: GameState,
): readonly AudioTrigger[] {
  if (!prev || next.tick < prev.tick) {
    return [];
  }

  const triggers: AudioTrigger[] = [];

  if (!prev.room.isBreakerTripped && next.room.isBreakerTripped) {
    triggers.push({ id: 'breaker_trip' });
  } else if (prev.room.isBreakerTripped && !next.room.isBreakerTripped) {
    triggers.push({ id: 'breaker_reset' });
  }

  const prevIncIds = new Set(prev.activeIncidents.map((i) => i.id));
  if (next.activeIncidents.some((i) => !prevIncIds.has(i.id))) {
    triggers.push({ id: 'alarm_incident' });
  }

  if (next.automation.totalAutoExecutions > prev.automation.totalAutoExecutions) {
    triggers.push({ id: 'runbook_trigger' });
  }

  const prevDoorIds = new Set(
    prev.pendingDeliveries
      .filter((d) => d.status === 'DELIVERED_AT_DOOR')
      .map((d) => d.id),
  );
  const newlyAtDoor = next.pendingDeliveries.some(
    (d) => d.status === 'DELIVERED_AT_DOOR' && !prevDoorIds.has(d.id),
  );
  if (newlyAtDoor) {
    triggers.push({ id: 'door_bell' });
  }

  const milestoneReached =
    next.currentEra > prev.currentEra ||
    next.contracts.completedCount > prev.contracts.completedCount ||
    next.research.completedTechIds.length > prev.research.completedTechIds.length ||
    next.achievements.unlocked.length > prev.achievements.unlocked.length;
  if (milestoneReached) {
    triggers.push({ id: 'milestone_chime' });
  }

  return triggers;
}

/**
 * Pure helper mapping dispatched player GameAction + resulting GameState into immediate tactile SFX.
 */
export function detectActionAudio(
  action: GameAction,
  prev: GameState,
  next: GameState,
): AudioTrigger | null {
  const result = next.lastActionResult;
  if (result && result.actionType === action.type && !result.accepted) {
    const isTerminalAction =
      action.type === 'RUN_DIAGNOSTIC_CMD' || action.type === 'APPLY_INCIDENT_FIX';
    return { id: isTerminalAction ? 'ssh_error' : 'ui_blocked' };
  }

  switch (action.type) {
    case 'TOGGLE_SERVER_POWER': {
      const unit = next.hardware.find((h) => h.id === action.nodeId);
      if (!unit) return null;
      return { id: unit.isPoweredOn ? 'power_toggle_on' : 'power_toggle_off' };
    }
    case 'TOGGLE_HARDWARE_POWER': {
      const unit = next.hardware.find((h) => h.id === action.instanceId);
      if (!unit) return null;
      return { id: unit.isPoweredOn ? 'power_toggle_on' : 'power_toggle_off' };
    }
    case 'SET_SERVER_OVERCLOCK':
      return {
        id: 'overclock_step',
        options: { overclockTier: action.tier },
      };
    case 'RESET_BREAKER':
      if (prev.room.isBreakerTripped && !next.room.isBreakerTripped) {
        return { id: 'breaker_reset' };
      }
      return { id: 'ui_click' };
    case 'RUN_DIAGNOSTIC_CMD':
      return { id: 'ssh_key' };
    case 'APPLY_INCIDENT_FIX': {
      const stillOpen = next.activeIncidents.some(
        (i) => i.id === action.incidentId,
      );
      return { id: stillOpen ? 'ssh_error' : 'ssh_ok' };
    }
    case 'HIRE_CREW_MEMBER':
      return { id: 'crew_hire' };
    case 'COMPLETE_POSTMORTEM':
      return { id: 'postmortem_complete' };
    case 'ADVANCE_ERA':
    case 'ACCEPT_CONTRACT':
    case 'RESOLVE_FINANCIAL_CRISIS':
    case 'DEPLOY_IAC_BLUEPRINT':
    case 'PRESTIGE_NEW_CAMPUS':
    case 'CLAIM_OKR_REWARD':
      return { id: 'milestone_chime' };
    case 'BUY_HARDWARE':
    case 'BUY_SERVER':
    case 'BUY_RACK_CABINET':
    case 'UPGRADE_GRID_TIER':
    case 'TOGGLE_ECO_MODE':
    case 'TOGGLE_AUTO_LOAD_SHEDDING':
    case 'RESET_ALL_OVERCLOCK':
    case 'TOGGLE_AC_TURBO':
    case 'START_RESEARCH':
    case 'START_INSTALL_DELIVERY':
    case 'INSTALL_ALL_DELIVERIES':
    case 'MAINTAIN_RACK':
    case 'TAKE_MICRO_BREAK':
    case 'SET_DIFFICULTY':
    case 'TOGGLE_RUNBOOK_RULE':
    case 'REORDER_RUNBOOK_RULE':
    case 'SET_CREW_SHIFT':
    case 'FIRE_CREW_MEMBER':
    case 'APPLY_OFFLINE_HANDOVER':
    case 'DISMISS_OFFLINE_HANDOVER':
    case 'SKIP_OKR':
      return { id: 'ui_click' };
    default:
      return null;
  }
}
