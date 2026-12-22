import { CREW_CONFIG, CREW_ROLES_BY_ID, HARDWARE_BY_ID } from '../data/index.ts';
import type { PostmortemTriggerKind, RoomTier } from '../data/index.ts';
import {
  appendFeedback,
  appendLog,
  createHardwareInstance,
  findRackForHardware,
  syncRacksUsage,
} from './modifiers.ts';
import type {
  ActiveIncident,
  CrewMemberInstance,
  CrewState,
  HardwareInstance,
  LogEntry,
  MaintenanceFeedback,
  PendingDelivery,
  RackCabinetInstance,
  RoomState,
} from './types.ts';

export function createInitialCrewState(): CrewState {
  return {
    members: [],
    totalSalariesPaid: 0,
  };
}

export function getMaxCrewSlots(roomTier: RoomTier): number {
  return CREW_CONFIG.maxCrewByRoomTier[roomTier] ?? 2;
}

export interface CrewPassiveBonuses {
  readonly coolingCapacityBonus: number;
  readonly filterWearMultiplier: number;
  readonly slaPenaltyMultiplier: number;
  readonly researchBonusActive: boolean;
}

/**
 * Aggregates passive team buffs from active (non-resting) specialists.
 */
export function computeCrewPassiveBonuses(crew: CrewState): CrewPassiveBonuses {
  let hasThermalEng = false;
  let hasCloudArch = false;
  for (const member of crew.members) {
    if (member.shiftMode !== 'active' || member.onBreakTicks > 0) continue;
    if (member.roleId === 'thermal_hw_eng') hasThermalEng = true;
    if (member.roleId === 'cloud_architect') hasCloudArch = true;
  }
  return {
    coolingCapacityBonus: hasThermalEng ? CREW_CONFIG.thermalEngCoolingBonus : 0,
    filterWearMultiplier: hasThermalEng
      ? CREW_CONFIG.thermalEngFilterWearMultiplier
      : 1.0,
    slaPenaltyMultiplier: hasCloudArch
      ? CREW_CONFIG.cloudArchitectSlaPenaltyMultiplier
      : 1.0,
    researchBonusActive: hasCloudArch,
  };
}

const L1_INCIDENT_IDS = new Set([
  'inc_disk_full_logs',
  'inc_network_cable_unplugged',
  'inc_memory_leak_hang',
]);

export interface CrewStepResult {
  readonly crew: CrewState;
  readonly hardware: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly room: RoomState;
  readonly nextEntitySeq: number;
  readonly lastTickCrewSalary: number;
  readonly triggeredPostmortems: readonly {
    readonly triggerKind: PostmortemTriggerKind;
    readonly sourceLabel: string;
  }[];
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
}

/**
 * Steps all hired DevOps specialists in parallel with automatic short breaks,
 * half-salary rest shifts, auto-installs, L1 incident resolution, breaker recovery,
 * and thermal/PSU repair.
 */
export function stepCrewMembers(params: {
  readonly tick: number;
  readonly crew: CrewState;
  readonly racks: readonly RackCabinetInstance[];
  readonly hardware: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly room: RoomState;
  readonly nextEntitySeq: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
}): CrewStepResult {
  const { tick, maxLogEntries, racks } = params;
  if (params.crew.members.length === 0) {
    return {
      crew: params.crew,
      hardware: params.hardware,
      pendingDeliveries: params.pendingDeliveries,
      activeIncidents: params.activeIncidents,
      room: params.room,
      nextEntitySeq: params.nextEntitySeq,
      lastTickCrewSalary: 0,
      triggeredPostmortems: [],
      logs: params.logs,
      nextLogId: params.nextLogId,
      recentFeedback: params.recentFeedback,
      nextFeedbackId: params.nextFeedbackId,
    };
  }

  let hardware = params.hardware;
  let pendingDeliveries = params.pendingDeliveries;
  let activeIncidents = params.activeIncidents;
  let room = params.room;
  let nextEntitySeq = params.nextEntitySeq;
  let logs = params.logs;
  let nextLogId = params.nextLogId;
  let recentFeedback = params.recentFeedback;
  let nextFeedbackId = params.nextFeedbackId;
  let lastTickCrewSalary = 0;
  const triggeredPostmortems: {
    readonly triggerKind: PostmortemTriggerKind;
    readonly sourceLabel: string;
  }[] = [];

  const updatedMembers: CrewMemberInstance[] = [];

  for (const rawMember of params.crew.members) {
    const roleDef = CREW_ROLES_BY_ID[rawMember.roleId];
    if (!roleDef) continue;

    // 1. Salary (50% during voluntary rest shift)
    const salary =
      rawMember.shiftMode === 'rest'
        ? roleDef.salaryPerTick * CREW_CONFIG.restSalaryMultiplier
        : roleDef.salaryPerTick;
    lastTickCrewSalary += salary;

    // 2. Voluntary rest shift
    if (rawMember.shiftMode === 'rest') {
      updatedMembers.push({
        ...rawMember,
        fatigue: Math.max(0, rawMember.fatigue - CREW_CONFIG.fatigueRecoveryPerRestTick),
        onBreakTicks: 0,
        activeTaskKind: null,
        activeTaskLabel: 'En descanso (50% salario)',
        taskRemainingTicks: 0,
        targetHardwareId: null,
      });
      continue;
    }

    // 3. Automatic short break (prevents destructive burnout lockout)
    if (rawMember.onBreakTicks > 0) {
      const nextBreak = rawMember.onBreakTicks - 1;
      updatedMembers.push({
        ...rawMember,
        fatigue: Math.max(0, rawMember.fatigue - CREW_CONFIG.fatigueRecoveryPerRestTick),
        onBreakTicks: nextBreak,
        activeTaskKind: null,
        activeTaskLabel: nextBreak > 0 ? `Pausa café (${nextBreak}t)` : null,
        taskRemainingTicks: 0,
        targetHardwareId: null,
      });
      continue;
    }

    let member: CrewMemberInstance = rawMember;

    // 4. Advance current task if assigned
    if (member.activeTaskKind !== null && member.taskRemainingTicks > 0) {
      const remaining = member.taskRemainingTicks - 1;
      const nextFatigue = Math.min(100, member.fatigue + CREW_CONFIG.fatiguePerWorkTick);
      if (remaining > 0) {
        updatedMembers.push({
          ...member,
          fatigue: nextFatigue,
          taskRemainingTicks: remaining,
        });
        continue;
      }

      // Complete active task
      if (member.activeTaskKind === 'install_delivery' && member.targetHardwareId) {
        const delivery = pendingDeliveries.find((d) => d.id === member.targetHardwareId);
        if (delivery && delivery.status === 'DELIVERED_AT_DOOR') {
          const spec = HARDWARE_BY_ID[delivery.hardwareId];
          let assignedRackId: string | null = null;
          if (spec.mountType === 'rack' || spec.mountType === 'rack_tor') {
            const synced = syncRacksUsage(racks, hardware, pendingDeliveries);
            const preferred = delivery.targetRackId
              ? synced.find((r) => r.id === delivery.targetRackId)
              : null;
            const autoRack = findRackForHardware(synced, delivery.hardwareId);
            assignedRackId = preferred?.id ?? autoRack?.id ?? null;
          }
          const mounted = createHardwareInstance(
            delivery.hardwareId,
            nextEntitySeq++,
            delivery.orderedAtTick,
            tick,
            'ONLINE',
            assignedRackId,
          );
          hardware = [...hardware, mounted];
          pendingDeliveries = pendingDeliveries.filter((d) => d.id !== delivery.id);
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'INFO',
            'crew',
            `${member.name} instaló ${mounted.hostname} en producción.`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
          const fbRes = appendFeedback(
            recentFeedback,
            nextFeedbackId,
            tick,
            'hardware',
            mounted.id,
            `${member.name} instaló ${mounted.hostname}`,
            'success',
          );
          recentFeedback = fbRes.recentFeedback;
          nextFeedbackId = fbRes.nextFeedbackId;
        }
      } else if (member.activeTaskKind === 'clean_filter' && member.targetHardwareId) {
        const unit = hardware.find((h) => h.id === member.targetHardwareId);
        if (unit) {
          hardware = hardware.map((h) =>
            h.id === unit.id ? { ...h, filterHealth: 100 } : h,
          );
          const fbRes = appendFeedback(
            recentFeedback,
            nextFeedbackId,
            tick,
            'hardware',
            unit.id,
            `Filtro 100% (${member.name})`,
            'cooling',
          );
          recentFeedback = fbRes.recentFeedback;
          nextFeedbackId = fbRes.nextFeedbackId;
        }
      } else if (member.activeTaskKind === 'reset_breaker') {
        if (room.isBreakerTripped) {
          room = {
            ...room,
            isBreakerTripped: false,
            overloadTicks: 0,
          };
          hardware = hardware.map((h) =>
            h.status === 'POWER_OUTAGE'
              ? { ...h, status: h.isPoweredOn ? 'ONLINE' : 'OFFLINE_MANUAL' }
              : h,
          );
          triggeredPostmortems.push({
            triggerKind: 'blackout_recovery',
            sourceLabel: 'Cuadro Eléctrico',
          });
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'INFO',
            'crew',
            `${member.name} rearmó el cuadro eléctrico automáticamente.`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
        }
      } else if (member.activeTaskKind === 'fix_incident' && member.targetHardwareId) {
        const inc = activeIncidents.find((i) => i.id === member.targetHardwareId);
        if (inc) {
          activeIncidents = activeIncidents.filter((i) => i.id !== inc.id);
          if (inc.targetHardwareId) {
            hardware = hardware.map((h) =>
              h.id === inc.targetHardwareId
                ? {
                    ...h,
                    diskUsedGb:
                      inc.incidentId === 'inc_disk_full_logs' || inc.rootCause === 'DISK_FULL'
                        ? 0
                        : h.diskUsedGb,
                    diskUsedRatio:
                      inc.incidentId === 'inc_disk_full_logs' || inc.rootCause === 'DISK_FULL'
                        ? 0
                        : h.diskUsedRatio,
                    diskWarningLogged:
                      inc.incidentId === 'inc_disk_full_logs' || inc.rootCause === 'DISK_FULL'
                        ? false
                        : h.diskWarningLogged,
                    memoryLeakRatio:
                      inc.incidentId === 'inc_memory_leak_hang' || inc.rootCause === 'OOM'
                        ? 0
                        : h.memoryLeakRatio,
                    ramUsedRatio:
                      inc.incidentId === 'inc_memory_leak_hang' || inc.rootCause === 'OOM'
                        ? Math.min(h.ramUsedRatio, 0.25)
                        : h.ramUsedRatio,
                    status: h.isPoweredOn ? 'ONLINE' : h.status,
                  }
                : h,
            );
          }
          if (
            inc.incidentId === 'inc_psu_burnout' ||
            inc.incidentId === 'inc_memory_leak_hang' ||
            inc.incidentId === 'inc_disk_full_logs' ||
            inc.incidentId === 'inc_traffic_spike'
          ) {
            triggeredPostmortems.push({
              triggerKind: inc.incidentId,
              sourceLabel: member.name,
            });
          }
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'INFO',
            'crew',
            `${member.name} resolvió ${inc.incidentId}.`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
          const fbRes = appendFeedback(
            recentFeedback,
            nextFeedbackId,
            tick,
            inc.targetHardwareId ? 'hardware' : 'room',
            inc.targetHardwareId,
            `Resuelto (${member.name})`,
            'success',
          );
          recentFeedback = fbRes.recentFeedback;
          nextFeedbackId = fbRes.nextFeedbackId;
        }
      }

      const needsBreak = nextFatigue >= 100;
      updatedMembers.push({
        ...member,
        fatigue: nextFatigue,
        onBreakTicks: needsBreak ? roleDef.breakDurationTicks : 0,
        activeTaskKind: null,
        activeTaskLabel: needsBreak ? `Pausa café (${roleDef.breakDurationTicks}t)` : null,
        taskRemainingTicks: 0,
        targetHardwareId: null,
      });
      continue;
    }

    // 5. Idle: pick up highest-priority role-appropriate task
    let nextTaskKind: CrewMemberInstance['activeTaskKind'] = null;
    let nextTaskLabel: string | null = null;
    let nextDuration = 0;
    let nextTargetId: string | null = null;

    if (member.roleId === 'junior_ops') {
      const doorDelivery = pendingDeliveries.find(
        (d) => d.status === 'DELIVERED_AT_DOOR',
      );
      if (doorDelivery) {
        nextTaskKind = 'install_delivery';
        nextTaskLabel = 'Instalando entrega';
        nextDuration = CREW_CONFIG.juniorInstallDurationTicks;
        nextTargetId = doorDelivery.id;
      } else {
        const dustyAc = hardware.find(
          (h) =>
            h.category === 'cooling' &&
            h.filterHealth < CREW_CONFIG.juniorFilterCleanThreshold &&
            h.status !== 'AWAITING_INSTALL' &&
            h.status !== 'INSTALLING',
        );
        if (dustyAc) {
          nextTaskKind = 'clean_filter';
          nextTaskLabel = `Limpiando ${dustyAc.hostname}`;
          nextDuration = CREW_CONFIG.juniorFilterCleanDurationTicks;
          nextTargetId = dustyAc.id;
        }
      }
    } else if (member.roleId === 'sre_oncall') {
      if (room.isBreakerTripped) {
        nextTaskKind = 'reset_breaker';
        nextTaskLabel = 'Rearmando cuadro';
        nextDuration = CREW_CONFIG.sreBreakerResetTicks;
        nextTargetId = null;
      } else {
        const l1 = activeIncidents.find((inc) => L1_INCIDENT_IDS.has(inc.incidentId));
        if (l1) {
          nextTaskKind = 'fix_incident';
          nextTaskLabel = `Resolviendo ${l1.incidentId}`;
          nextDuration = CREW_CONFIG.sreIncidentFixTicks;
          nextTargetId = l1.id;
        }
      }
    } else if (member.roleId === 'thermal_hw_eng') {
      const psuFault = activeIncidents.find(
        (inc) =>
          inc.incidentId === 'inc_psu_burnout' ||
          inc.incidentId === 'inc_overheating',
      );
      if (psuFault) {
        nextTaskKind = 'fix_incident';
        nextTaskLabel = `Reparando ${psuFault.incidentId}`;
        nextDuration = CREW_CONFIG.thermalEngFaultRepairTicks;
        nextTargetId = psuFault.id;
      }
    }

    if (nextTaskKind !== null) {
      member = {
        ...member,
        fatigue: Math.min(100, member.fatigue + CREW_CONFIG.fatiguePerWorkTick * 0.5),
        activeTaskKind: nextTaskKind,
        activeTaskLabel: nextTaskLabel,
        taskRemainingTicks: nextDuration,
        targetHardwareId: nextTargetId,
      };
    } else {
      // Gentle fatigue recovery while on standby
      member = {
        ...member,
        fatigue: Math.max(0, member.fatigue - 0.5),
        activeTaskLabel:
          member.roleId === 'cloud_architect'
            ? 'Acelerando I+D (+50%)'
            : 'Patrullando sala',
      };
    }

    updatedMembers.push(member);
  }

  return {
    crew: {
      members: updatedMembers,
      totalSalariesPaid:
        Math.round((params.crew.totalSalariesPaid + lastTickCrewSalary) * 100) / 100,
    },
    hardware,
    pendingDeliveries,
    activeIncidents,
    room,
    nextEntitySeq,
    lastTickCrewSalary,
    triggeredPostmortems,
    logs,
    nextLogId,
    recentFeedback,
    nextFeedbackId,
  };
}
