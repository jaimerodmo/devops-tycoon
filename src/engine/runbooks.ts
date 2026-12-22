import {
  ALL_RUNBOOK_IDS,
  HARDWARE_BY_ID,
  RUNBOOK_DEFINITIONS,
  RUNBOOKS_BY_ID,
  RUNBOOKS_CONFIG,
} from '../data/index.ts';
import type { EraId, RunbookRuleId, TechId } from '../data/index.ts';
import { appendFeedback, appendLog } from './modifiers.ts';
import type {
  ActiveIncident,
  AutomationState,
  HardwareInstance,
  LogEntry,
  MaintenanceFeedback,
  RoomState,
  RunbookExecutionLog,
  TrafficState,
} from './types.ts';

/**
 * Pure initial automation state: all 6 rules ordered by default priority, disabled by default.
 */
export function createInitialAutomationState(): AutomationState {
  const enabledRuleIds: RunbookRuleId[] = [];
  const cooldownsByRule = {} as Record<RunbookRuleId, number>;
  for (const def of RUNBOOK_DEFINITIONS) {
    if (def.defaultEnabled) {
      enabledRuleIds.push(def.id);
    }
    cooldownsByRule[def.id] = 0;
  }
  return {
    enabledRuleIds,
    rulePriorityOrder: [...ALL_RUNBOOK_IDS],
    cooldownsByRule,
    totalAutoExecutions: 0,
    executionLog: [],
  };
}

/**
 * Returns true if the runbook's Era and tech prerequisites are satisfied.
 */
export function isRunbookUnlocked(
  ruleId: RunbookRuleId,
  currentEra: EraId,
  completedTechIds: readonly TechId[],
): boolean {
  const def = RUNBOOKS_BY_ID[ruleId];
  if (!def) return false;
  if (currentEra < def.minEra) return false;
  if (def.requiredTechId !== null && !completedTechIds.includes(def.requiredTechId)) {
    return false;
  }
  return true;
}

export interface RunbooksStepResult {
  readonly automation: AutomationState;
  readonly hardware: readonly HardwareInstance[];
  readonly room: RoomState;
  readonly traffic: TrafficState;
  readonly activeIncidents: readonly ActiveIncident[];
  readonly money: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
}

function appendExecutionEntry(
  log: readonly RunbookExecutionLog[],
  tick: number,
  ruleId: RunbookRuleId,
  summary: string,
): readonly RunbookExecutionLog[] {
  const next: RunbookExecutionLog[] = [
    { tick, ruleId, summary },
    ...log,
  ];
  return next.length > RUNBOOKS_CONFIG.maxLogEntries
    ? next.slice(0, RUNBOOKS_CONFIG.maxLogEntries)
    : next;
}

/**
 * Evaluates all enabled, unlocked IF-THEN Runbooks deterministically in `rulePriorityOrder`.
 * Zero engineer burnout added, strict per-rule cooldowns, 100% pure TypeScript.
 */
export function evaluateRunbooksStep(params: {
  readonly tick: number;
  readonly currentEra: EraId;
  readonly completedTechIds: readonly TechId[];
  readonly automation: AutomationState;
  readonly hardware: readonly HardwareInstance[];
  readonly room: RoomState;
  readonly traffic: TrafficState;
  readonly activeIncidents: readonly ActiveIncident[];
  readonly tariffMultiplier: number;
  readonly money: number;
  readonly overdraftLimit: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
}): RunbooksStepResult {
  const { tick, currentEra, completedTechIds, tariffMultiplier, overdraftLimit, maxLogEntries } =
    params;

  let hardware = params.hardware;
  let room = params.room;
  let traffic = params.traffic;
  let activeIncidents = params.activeIncidents;
  let money = params.money;
  let logs = params.logs;
  let nextLogId = params.nextLogId;
  let recentFeedback = params.recentFeedback;
  let nextFeedbackId = params.nextFeedbackId;

  const cooldowns: Record<RunbookRuleId, number> = {
    ...params.automation.cooldownsByRule,
  };
  for (const id of ALL_RUNBOOK_IDS) {
    const prev = cooldowns[id] ?? 0;
    cooldowns[id] = prev > 0 ? prev - 1 : 0;
  }

  let totalAutoExecutions = params.automation.totalAutoExecutions;
  let executionLog = params.automation.executionLog;

  if (room.isBreakerTripped || params.automation.enabledRuleIds.length === 0) {
    return {
      automation: {
        ...params.automation,
        cooldownsByRule: cooldowns,
      },
      hardware,
      room,
      traffic,
      activeIncidents,
      money,
      logs,
      nextLogId,
      recentFeedback,
      nextFeedbackId,
    };
  }

  const enabledSet = new Set(params.automation.enabledRuleIds);
  const recordExec = (ruleId: RunbookRuleId, summary: string, targetHardwareId: string | null) => {
    cooldowns[ruleId] = RUNBOOKS_BY_ID[ruleId].cooldownTicks;
    totalAutoExecutions += 1;
    executionLog = appendExecutionEntry(executionLog, tick, ruleId, summary);
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      tick,
      'INFO',
      'runbook',
      `[AUTO] ${RUNBOOKS_BY_ID[ruleId].name}: ${summary}`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
    const fbRes = appendFeedback(
      recentFeedback,
      nextFeedbackId,
      tick,
      targetHardwareId !== null ? 'hardware' : 'room',
      targetHardwareId,
      summary,
      'info',
    );
    recentFeedback = fbRes.recentFeedback;
    nextFeedbackId = fbRes.nextFeedbackId;
  };

  for (const ruleId of params.automation.rulePriorityOrder) {
    if (!enabledSet.has(ruleId)) continue;
    if (!isRunbookUnlocked(ruleId, currentEra, completedTechIds)) continue;
    if ((cooldowns[ruleId] ?? 0) > 0) continue;

    switch (ruleId) {
      case 'rb_temp_ac_turbo': {
        if (room.temperatureC >= RUNBOOKS_CONFIG.tempTurboOnC) {
          let toggled = 0;
          hardware = hardware.map((unit) => {
            if (
              unit.category === 'cooling' &&
              unit.isPoweredOn &&
              !unit.turboMode &&
              unit.status !== 'POWER_OUTAGE'
            ) {
              toggled += 1;
              return { ...unit, turboMode: true };
            }
            return unit;
          });
          if (toggled > 0) {
            recordExec(
              ruleId,
              `A/C Turbo ON (${room.temperatureC.toFixed(1)} °C)`,
              null,
            );
          }
        } else if (room.temperatureC <= RUNBOOKS_CONFIG.tempTurboOffC) {
          let toggled = 0;
          hardware = hardware.map((unit) => {
            if (unit.category === 'cooling' && unit.turboMode) {
              toggled += 1;
              return { ...unit, turboMode: false };
            }
            return unit;
          });
          if (toggled > 0) {
            recordExec(
              ruleId,
              `A/C Turbo OFF (${room.temperatureC.toFixed(1)} °C)`,
              null,
            );
          }
        }
        break;
      }

      case 'rb_tariff_eco_shield': {
        if (tariffMultiplier >= RUNBOOKS_CONFIG.tariffEcoOnMultiplier) {
          const hadOc = hardware.some(
            (u) => u.category === 'compute' && u.overclockTier > 0,
          );
          if (!room.ecoModeActive || hadOc) {
            room = { ...room, ecoModeActive: true };
            hardware = hardware.map((u) =>
              u.category === 'compute' && u.overclockTier > 0
                ? { ...u, overclockTier: 0 }
                : u,
            );
            recordExec(
              ruleId,
              `Eco ON + OC 1.0x (tarifa ${tariffMultiplier.toFixed(2)}x)`,
              null,
            );
          }
        } else if (
          tariffMultiplier <= RUNBOOKS_CONFIG.tariffEcoOffMultiplier &&
          room.ecoModeActive
        ) {
          room = { ...room, ecoModeActive: false };
          recordExec(
            ruleId,
            `Eco OFF (tarifa ${tariffMultiplier.toFixed(2)}x)`,
            null,
          );
        }
        break;
      }

      case 'rb_disk_auto_clean': {
        const target = hardware.find(
          (u) =>
            u.category === 'compute' &&
            u.isPoweredOn &&
            u.status !== 'AWAITING_INSTALL' &&
            u.status !== 'INSTALLING' &&
            (u.diskUsedRatio >= RUNBOOKS_CONFIG.diskCleanThresholdRatio ||
              activeIncidents.some(
                (inc) =>
                  inc.targetHardwareId === u.id &&
                  (inc.incidentId === 'inc_disk_full_logs' ||
                    inc.rootCause === 'DISK_FULL'),
              )),
        );
        if (target) {
          hardware = hardware.map((u) =>
            u.id === target.id
              ? {
                  ...u,
                  diskUsedGb: 0,
                  diskUsedRatio: 0,
                  diskWarningLogged: false,
                  status: u.status === 'DISK_FULL' ? 'ONLINE' : u.status,
                }
              : u,
          );
          activeIncidents = activeIncidents.filter(
            (inc) =>
              !(
                inc.targetHardwareId === target.id &&
                (inc.incidentId === 'inc_disk_full_logs' ||
                  inc.rootCause === 'DISK_FULL')
              ),
          );
          recordExec(ruleId, `Logs purgados en ${target.hostname}`, target.id);
        }
        break;
      }

      case 'rb_oom_auto_restart': {
        const oomInc = activeIncidents.find(
          (inc) =>
            inc.incidentId === 'inc_memory_leak_hang' || inc.rootCause === 'OOM',
        );
        if (oomInc) {
          activeIncidents = activeIncidents.filter((inc) => inc.id !== oomInc.id);
          if (oomInc.targetHardwareId) {
            const specRamReset = 0.25;
            hardware = hardware.map((u) =>
              u.id === oomInc.targetHardwareId
                ? {
                    ...u,
                    ramUsedRatio: Math.min(u.ramUsedRatio, specRamReset),
                    memoryLeakRatio: 0,
                    ramWarningLogged: false,
                    uptimeTicks: 0,
                    status: u.isPoweredOn ? 'ONLINE' : u.status,
                  }
                : u,
            );
          }
          const targetHost = oomInc.targetHardwareId
            ? (hardware.find((u) => u.id === oomInc.targetHardwareId)?.hostname ??
              'nodo')
            : 'nodo';
          recordExec(
            ruleId,
            `Auto-restart OOM en ${targetHost}`,
            oomInc.targetHardwareId,
          );
        }
        break;
      }

      case 'rb_filter_preventive': {
        const coolingTarget = hardware.find(
          (u) =>
            u.category === 'cooling' &&
            u.filterHealth < RUNBOOKS_CONFIG.filterMaintainThreshold &&
            u.status !== 'AWAITING_INSTALL' &&
            u.status !== 'INSTALLING',
        );
        if (
          coolingTarget &&
          money - RUNBOOKS_CONFIG.filterMaintainCost >= overdraftLimit
        ) {
          money -= RUNBOOKS_CONFIG.filterMaintainCost;
          hardware = hardware.map((u) =>
            u.id === coolingTarget.id ? { ...u, filterHealth: 100 } : u,
          );
          recordExec(
            ruleId,
            `Filtro limpiado en ${coolingTarget.hostname} (-$${RUNBOOKS_CONFIG.filterMaintainCost})`,
            coolingTarget.id,
          );
        }
        break;
      }

      case 'rb_surge_rate_limit': {
        const dropRatio =
          traffic.incomingRps > 0
            ? traffic.droppedRps / traffic.incomingRps
            : 0;
        if (
          dropRatio >= RUNBOOKS_CONFIG.surgeDropRatioThreshold &&
          traffic.rateLimitRemainingTicks === 0
        ) {
          traffic = {
            ...traffic,
            rateLimitRemainingTicks: 20,
            rateLimitUsedInCycle: true,
          };
          const perimeterUnit = hardware.find((u) => {
            const specs = HARDWARE_BY_ID[u.hardwareId].specs;
            return specs.kind === 'network' && specs.networkRole === 'perimeter';
          });
          recordExec(
            ruleId,
            `Rate-Limit ON (${Math.round(dropRatio * 100)}% descarte)`,
            perimeterUnit?.id ?? null,
          );
        }
        break;
      }
    }
  }

  return {
    automation: {
      ...params.automation,
      cooldownsByRule: cooldowns,
      totalAutoExecutions,
      executionLog,
    },
    hardware,
    room,
    traffic,
    activeIncidents,
    money,
    logs,
    nextLogId,
    recentFeedback,
    nextFeedbackId,
  };
}
