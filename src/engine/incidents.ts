import {
  COMPUTE_RESOURCE_CONFIG,
  HARDWARE_BY_ID,
  INCIDENT_CONFIG,
  INCIDENTS_BY_ID,
  POWER_CONFIG,
} from '../data/index.ts';
import type {
  BurnoutBand,
  IncidentId,
  IncidentRootCause,
  ThermalBand,
} from '../data/index.ts';
import {
  appendLog,
  deriveHardwareStatus,
  getEffectiveOverclockTier,
  getOverclockProfile,
  isHardwareOperational,
} from './modifiers.ts';
import { isServerInEcoMode } from './power.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  HardwareInstance,
  LogEntry,
  RackCabinetInstance,
  Rng,
  RoomState,
} from './types.ts';

export interface IncidentsStepResult {
  readonly activeIncidents: readonly ActiveIncident[];
  readonly incidentCooldowns: Readonly<Record<IncidentId, number>>;
  readonly globalIncidentCooldownTicks: number;
  readonly hardware: readonly HardwareInstance[];
  readonly reputationDelta: number;
  readonly nextEntitySeq: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Executes Step 6: evaluates incident lifecycles (traffic spike countdown, Watchdog OOM auto-restart,
 * and decommissioned hardware cleanup) and checks deterministic/stochastic triggers with global
 * cooldown and hidden root causes.
 */
export function evaluateIncidentsStep(params: {
  readonly tick: number;
  readonly hardware: readonly HardwareInstance[];
  readonly racks?: readonly RackCabinetInstance[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly incidentCooldowns: Readonly<Record<IncidentId, number>>;
  readonly globalIncidentCooldownTicks: number;
  readonly room: RoomState;
  readonly thermalBand: ThermalBand;
  readonly burnoutBand: BurnoutBand;
  readonly reputation: number;
  readonly tickAvailability: number;
  readonly modifiers: DerivedModifiers;
  readonly incidentProbMultiplier?: number;
  readonly incidentCooldownMultiplier?: number;
  readonly nextEntitySeq: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly rng: Rng;
}): IncidentsStepResult {
  const {
    tick,
    racks = [],
    room,
    thermalBand,
    burnoutBand,
    reputation,
    tickAvailability,
    modifiers,
    maxLogEntries,
    rng,
  } = params;
  const probScale = Math.max(0.1, params.incidentProbMultiplier ?? 1.0);
  const cdScale = Math.max(0.5, params.incidentCooldownMultiplier ?? 1.0);
  const scaleCooldown = (base: number): number => Math.round(base * cdScale);

  let logs = params.logs;
  let nextLogId = params.nextLogId;
  let nextEntitySeq = params.nextEntitySeq;
  let reputationDelta = 0;

  const canTriggerFault = params.globalIncidentCooldownTicks <= 0;
  let globalIncidentCooldownTicks = Math.max(
    0,
    params.globalIncidentCooldownTicks - 1,
  );
  let faultTriggeredThisTick = false;

  const cooldowns: Record<IncidentId, number> = {
    inc_disk_full_logs: Math.max(
      0,
      params.incidentCooldowns.inc_disk_full_logs - 1,
    ),
    inc_overheating: Math.max(0, params.incidentCooldowns.inc_overheating - 1),
    inc_psu_burnout: Math.max(0, params.incidentCooldowns.inc_psu_burnout - 1),
    inc_traffic_spike: Math.max(
      0,
      params.incidentCooldowns.inc_traffic_spike - 1,
    ),
    inc_network_cable_unplugged: Math.max(
      0,
      params.incidentCooldowns.inc_network_cable_unplugged - 1,
    ),
    inc_memory_leak_hang: Math.max(
      0,
      params.incidentCooldowns.inc_memory_leak_hang - 1,
    ),
  };

  let hardware = [...params.hardware];
  const survivingIncidents: ActiveIncident[] = [];

  // 1. Update existing active incidents (traffic spike countdown, Watchdog OOM auto-restart, decommissioned hardware cleanup)
  for (const incident of params.activeIncidents) {
    // 1a. Global traffic spike countdown and survival bonus
    if (incident.incidentId === 'inc_traffic_spike') {
      const nextAvailabilitySum = incident.availabilitySum + tickAvailability;
      const nextSamples = incident.availabilitySamples + 1;
      const nextRemaining = (incident.remainingTicks ?? 1) - 1;

      if (nextRemaining <= 0) {
        const avgSla =
          nextSamples > 0 ? nextAvailabilitySum / nextSamples : 1.0;
        const def = INCIDENTS_BY_ID.inc_traffic_spike;
        const threshold = def.effects.surviveSlaThreshold ?? 0.95;
        const bonus = def.effects.surviveReputationBonus ?? 0;

        if (avgSla >= threshold && bonus > 0) {
          reputationDelta += bonus;
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'INFO',
            'traffic',
            `Viral traffic spike survived with ${(avgSla * 100).toFixed(1)}% SLA (+${bonus} reputation)`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
        } else {
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'INFO',
            'traffic',
            `Viral traffic spike ended (avg SLA ${(avgSla * 100).toFixed(1)}%)`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
        }

        cooldowns.inc_traffic_spike = scaleCooldown(def.trigger.cooldownTicks);
        continue;
      }

      survivingIncidents.push({
        ...incident,
        remainingTicks: nextRemaining,
        availabilitySum: nextAvailabilitySum,
        availabilitySamples: nextSamples,
      });
      continue;
    }

    // Drop target-scoped incidents if hardware was sold/removed
    if (
      incident.targetHardwareId !== null &&
      !hardware.some((unit) => unit.id === incident.targetHardwareId)
    ) {
      continue;
    }

    // 1b. Automated Watchdog Daemon OOM restart (tech_watchdog_daemon)
    if (
      incident.incidentId === 'inc_memory_leak_hang' &&
      modifiers.autoWatchdogDelayTicks !== null &&
      tick - incident.startedAtTick >= modifiers.autoWatchdogDelayTicks
    ) {
      const targetIdx = hardware.findIndex(
        (unit) => unit.id === incident.targetHardwareId,
      );
      if (targetIdx >= 0) {
        const targetUnit = hardware[targetIdx];
        hardware[targetIdx] = {
          ...targetUnit,
          uptimeTicks: 0,
          memoryLeakRatio: 0,
          ramUsedRatio: COMPUTE_RESOURCE_CONFIG.baseRamRatio,
          ramWarningLogged: false,
        };
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'INFO',
          targetUnit.hostname,
          `Watchdog Daemon auto-restarted hung worker (OOM cleared automatically after ${modifiers.autoWatchdogDelayTicks}t).`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      }
      globalIncidentCooldownTicks = Math.max(
        globalIncidentCooldownTicks,
        scaleCooldown(INCIDENT_CONFIG.globalCooldownTicksAfterResolution),
      );
      continue;
    }

    survivingIncidents.push(incident);
  }

  const activeIncidents: ActiveIncident[] = [...survivingIncidents];

  const hasIncidentOnTarget = (
    incidentId: IncidentId,
    targetHardwareId: string | null,
  ): boolean =>
    activeIncidents.some(
      (inc) =>
        inc.incidentId === incidentId &&
        inc.targetHardwareId === targetHardwareId,
    );

  const hasRootCauseOnTarget = (
    rootCause: IncidentRootCause,
    targetHardwareId: string | null,
  ): boolean =>
    activeIncidents.some(
      (inc) =>
        inc.rootCause === rootCause &&
        inc.targetHardwareId === targetHardwareId,
    );

  // 2. Trigger evaluation for Era 1 incidents (faults gated by globalIncidentCooldownTicks)

  // 2a. inc_disk_full_logs (DISK_FULL: server ON, RPS degraded 30-50%)
  if (canTriggerFault && !faultTriggeredThisTick) {
    const def = INCIDENTS_BY_ID.inc_disk_full_logs;
    const threshold = def.trigger.thresholdValue ?? 1.0;
    if (tick >= def.trigger.minTick && cooldowns.inc_disk_full_logs <= 0) {
      for (const unit of hardware) {
        if (
          unit.category === 'compute' &&
          unit.isPoweredOn &&
          isHardwareOperational(unit.status) &&
          unit.diskUsedRatio >= threshold &&
          !hasIncidentOnTarget('inc_disk_full_logs', unit.id) &&
          !hasRootCauseOnTarget('DISK_FULL', unit.id)
        ) {
          activeIncidents.push({
            id: `inc_${nextEntitySeq++}`,
            incidentId: 'inc_disk_full_logs',
            targetHardwareId: unit.id,
            startedAtTick: tick,
            remainingTicks: null,
            trafficMultiplier: null,
            availabilitySum: 0,
            availabilitySamples: 0,
            watchdogTriggered: false,
            rootCause: 'DISK_FULL',
            isPowerOff: false,
            discoveredClues: [],
            symptomText: def.symptomText,
          });
          cooldowns.inc_disk_full_logs = def.trigger.cooldownTicks;
          globalIncidentCooldownTicks = Math.max(
            globalIncidentCooldownTicks,
            INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
          );
          faultTriggeredThisTick = true;
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'ERR',
            unit.hostname,
            `${def.symptomText} — node degraded (run diagnostics)`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
          break;
        }
      }
    }
  }

  // 2b. inc_overheating (OVERHEAT: throttling while warm, or OFFLINE_FAULT if room temp >= overheatPowerOffTempC)
  if (canTriggerFault && !faultTriggeredThisTick) {
    const def = INCIDENTS_BY_ID.inc_overheating;
    const threshold = def.trigger.thresholdValue ?? 36.0;
    const guaranteed = def.trigger.guaranteedThresholdValue ?? 45.0;
    const hasAnyOverheat = activeIncidents.some(
      (inc) => inc.incidentId === 'inc_overheating',
    );
    if (
      tick >= def.trigger.minTick &&
      cooldowns.inc_overheating <= 0 &&
      !hasAnyOverheat &&
      room.temperatureC >= threshold
    ) {
      const prob =
        room.temperatureC >= guaranteed ? 1.0 : def.trigger.baseProbPerTick;
      if (rng() < prob) {
        const targetServer =
          hardware.find(
            (u) =>
              u.category === 'compute' &&
              u.isPoweredOn &&
              isHardwareOperational(u.status) &&
              !hasRootCauseOnTarget('OVERHEAT', u.id),
          ) ?? null;
        if (targetServer !== null) {
          const isPowerOff =
            room.temperatureC >= INCIDENT_CONFIG.overheatPowerOffTempC;
          const symptomText = isPowerOff
            ? 'Host inaccesible (0 RPS)'
            : def.symptomText;

          activeIncidents.push({
            id: `inc_${nextEntitySeq++}`,
            incidentId: 'inc_overheating',
            targetHardwareId: targetServer.id,
            startedAtTick: tick,
            remainingTicks: null,
            trafficMultiplier: null,
            availabilitySum: 0,
            availabilitySamples: 0,
            watchdogTriggered: false,
            rootCause: 'OVERHEAT',
            isPowerOff,
            discoveredClues: [],
            symptomText,
          });
          cooldowns.inc_overheating = def.trigger.cooldownTicks;
          globalIncidentCooldownTicks = Math.max(
            globalIncidentCooldownTicks,
            INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
          );
          faultTriggeredThisTick = true;
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'ERR',
            targetServer.hostname,
            `${symptomText} — anomaly detected (run diagnostics)`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
        }
      }
    }
  }

  // 2c. inc_psu_burnout (HARDWARE_FAULT: component damaged, server drops to OFFLINE_FAULT, 0 RPS)
  if (canTriggerFault && !faultTriggeredThisTick) {
    const def = INCIDENTS_BY_ID.inc_psu_burnout;
    if (tick >= def.trigger.minTick && cooldowns.inc_psu_burnout <= 0) {
      let upsMultiplier = 1.0;
      for (const unit of hardware) {
        if (
          unit.category === def.trigger.mitigatedByHardwareCategory &&
          isHardwareOperational(unit.status)
        ) {
          const upsSpec = HARDWARE_BY_ID[unit.hardwareId];
          const unitMult =
            upsSpec.specs.kind === 'power'
              ? upsSpec.specs.psuFailureMultiplier
              : (def.trigger.hardwareMitigationMultiplier ?? 1.0);
          upsMultiplier = Math.min(upsMultiplier, unitMult);
        }
      }

      const wearMultiplier = def.trigger.scalesWithThermalWear
        ? thermalBand.wearMultiplier
        : 1.0;

      for (const unit of hardware) {
        if (
          unit.category !== 'compute' ||
          !unit.isPoweredOn ||
          !isHardwareOperational(unit.status) ||
          hasIncidentOnTarget('inc_psu_burnout', unit.id) ||
          hasRootCauseOnTarget('HARDWARE_FAULT', unit.id)
        ) {
          continue;
        }
        const item = HARDWARE_BY_ID[unit.hardwareId];
        const overloadPsuMult = room.powerOverloadActive
          ? POWER_CONFIG.overloadPsuFailureMultiplier
          : 1.0;
        const ecoActive = isServerInEcoMode(unit, room.ecoModeActive, racks);
        const ocRiskMult = getOverclockProfile(
          getEffectiveOverclockTier(unit, ecoActive),
        ).incidentRiskMultiplier;
        const prob = Math.min(
          1,
          def.trigger.baseProbPerTick *
            probScale *
            item.failureRateMultiplier *
            wearMultiplier *
            upsMultiplier *
            modifiers.psuFailureMultiplier *
            overloadPsuMult *
            ocRiskMult,
        );
        if (rng() < prob) {
          activeIncidents.push({
            id: `inc_${nextEntitySeq++}`,
            incidentId: 'inc_psu_burnout',
            targetHardwareId: unit.id,
            startedAtTick: tick,
            remainingTicks: null,
            trafficMultiplier: null,
            availabilitySum: 0,
            availabilitySamples: 0,
            watchdogTriggered: false,
            rootCause: 'HARDWARE_FAULT',
            isPowerOff: true,
            discoveredClues: [],
            symptomText: def.symptomText,
          });
          cooldowns.inc_psu_burnout = scaleCooldown(def.trigger.cooldownTicks);
          globalIncidentCooldownTicks = Math.max(
            globalIncidentCooldownTicks,
            scaleCooldown(INCIDENT_CONFIG.globalCooldownTicksAfterResolution),
          );
          faultTriggeredThisTick = true;
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'ERR',
            unit.hostname,
            `${def.symptomText} — node powered off (OFFLINE_FAULT)`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
          break;
        }
      }
    }
  }

  // 2d. inc_traffic_spike (global viral traffic surge — not a server fault)
  {
    const def = INCIDENTS_BY_ID.inc_traffic_spike;
    if (
      tick >= def.trigger.minTick &&
      cooldowns.inc_traffic_spike <= 0 &&
      !hasIncidentOnTarget('inc_traffic_spike', null)
    ) {
      const highRepMult =
        def.trigger.highReputationThreshold !== undefined &&
        reputation >= def.trigger.highReputationThreshold
          ? (def.trigger.highReputationMultiplier ?? 1.0)
          : 1.0;
      const prob = Math.min(1, def.trigger.baseProbPerTick * probScale * highRepMult);
      if (rng() < prob) {
        const minMult = def.effects.trafficMultiplierMin ?? 1.8;
        const maxMult = def.effects.trafficMultiplierMax ?? 2.5;
        const minDur = def.effects.durationTicksMin ?? 35;
        const maxDur = def.effects.durationTicksMax ?? 50;

        const trafficMultiplier = minMult + rng() * (maxMult - minMult);
        const durationTicks = Math.round(minDur + rng() * (maxDur - minDur));

        activeIncidents.push({
          id: `inc_${nextEntitySeq++}`,
          incidentId: 'inc_traffic_spike',
          targetHardwareId: null,
          startedAtTick: tick,
          remainingTicks: durationTicks,
          trafficMultiplier,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: null,
          isPowerOff: false,
          discoveredClues: [],
          symptomText: def.symptomText,
        });
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          'traffic',
          `Viral traffic spike ("Slashdot effect")! ${trafficMultiplier.toFixed(2)}x demand for ${durationTicks} ticks`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      }
    }
  }

  // 2e. inc_network_cable_unplugged (conditional stochastic when >= 3 connected equipment)
  if (canTriggerFault && !faultTriggeredThisTick) {
    const def = INCIDENTS_BY_ID.inc_network_cable_unplugged;
    const minConnected = def.trigger.thresholdValue ?? 3;
    const onlineEquipment = hardware.filter(
      (unit) =>
        (unit.category === 'compute' ||
          unit.category === 'network' ||
          unit.category === 'power') &&
        unit.isPoweredOn &&
        isHardwareOperational(unit.status),
    );
    const onlineCompute = onlineEquipment.filter(
      (unit) => unit.category === 'compute',
    );
    const onlineSwitches = onlineEquipment.filter(
      (unit) => unit.category === 'network',
    );

    if (
      tick >= def.trigger.minTick &&
      cooldowns.inc_network_cable_unplugged <= 0 &&
      onlineEquipment.length >= minConnected &&
      (onlineCompute.length > 0 || onlineSwitches.length > 0)
    ) {
      const fatigueMult =
        burnoutBand.id === 'fatigued' || burnoutBand.id === 'critical'
          ? (def.trigger.fatigueMultiplier ?? 1.0)
          : 1.0;

      // Operational Perimeter Firewall filters network incidents globally; best ToR switch reduces link faults
      let firewallFaultMult = 1.0;
      let torFaultMult = 1.0;
      const onlineTorSwitches: HardwareInstance[] = [];
      for (const sw of onlineSwitches) {
        const spec = HARDWARE_BY_ID[sw.hardwareId];
        if (spec.specs.kind === 'network') {
          if (spec.specs.networkRole === 'perimeter') {
            firewallFaultMult = Math.min(
              firewallFaultMult,
              spec.specs.networkFaultMultiplier,
            );
          } else {
            torFaultMult = Math.min(
              torFaultMult,
              spec.specs.networkFaultMultiplier,
            );
            onlineTorSwitches.push(sw);
          }
        }
      }

      const prob = Math.min(
        1,
        def.trigger.baseProbPerTick *
          probScale *
          fatigueMult *
          modifiers.networkCableProbMultiplier *
          firewallFaultMult *
          torFaultMult,
      );

      if (rng() < prob) {
        const uplinkChance = def.effects.switchUplinkFailureChance ?? 0.15;
        let target: HardwareInstance | null = null;
        if (onlineSwitches.length > 0 && rng() < uplinkChance) {
          target = onlineTorSwitches[0] ?? onlineSwitches[0];
        } else if (onlineCompute.length > 0) {
          const idx = Math.min(
            onlineCompute.length - 1,
            Math.floor(rng() * onlineCompute.length),
          );
          target = onlineCompute[idx];
        }

        if (
          target !== null &&
          !hasIncidentOnTarget('inc_network_cable_unplugged', target.id)
        ) {
          activeIncidents.push({
            id: `inc_${nextEntitySeq++}`,
            incidentId: 'inc_network_cable_unplugged',
            targetHardwareId: target.id,
            startedAtTick: tick,
            remainingTicks: null,
            trafficMultiplier: null,
            availabilitySum: 0,
            availabilitySamples: 0,
            watchdogTriggered: false,
            rootCause: null,
            isPowerOff: false,
            discoveredClues: [],
            symptomText: def.symptomText,
          });
          cooldowns.inc_network_cable_unplugged = scaleCooldown(
            def.trigger.cooldownTicks,
          );
          globalIncidentCooldownTicks = Math.max(
            globalIncidentCooldownTicks,
            scaleCooldown(INCIDENT_CONFIG.globalCooldownTicksAfterResolution),
          );
          faultTriggeredThisTick = true;
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'ERR',
            target.hostname,
            target.category === 'network'
              ? 'Switch uplink cable unplugged — 100% packet loss!'
              : 'Ethernet cable unplugged — node isolated from network',
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
        }
      }
    }
  }

  // 2f. inc_memory_leak_hang (OOM: server ON, degraded/intermittent RPS; Watchdog mitigates prob, pre-captures top clue, and auto-restarts)
  if (canTriggerFault && !faultTriggeredThisTick) {
    const def = INCIDENTS_BY_ID.inc_memory_leak_hang;
    const minUptime = def.trigger.minUptimeTicks ?? 240;
    const swapThreshold = def.trigger.thresholdValue ?? 0.9;
    const guaranteedThreshold = def.trigger.guaranteedThresholdValue ?? 1.0;

    if (tick >= def.trigger.minTick && cooldowns.inc_memory_leak_hang <= 0) {
      for (const unit of hardware) {
        if (
          unit.category !== 'compute' ||
          !unit.isPoweredOn ||
          !isHardwareOperational(unit.status) ||
          unit.uptimeTicks < minUptime ||
          hasIncidentOnTarget('inc_memory_leak_hang', unit.id) ||
          hasRootCauseOnTarget('OOM', unit.id)
        ) {
          continue;
        }

        const ecoActive = isServerInEcoMode(unit, room.ecoModeActive, racks);
        const ocRiskMult = getOverclockProfile(
          getEffectiveOverclockTier(unit, ecoActive),
        ).incidentRiskMultiplier;
        const oomProb = Math.min(
          1,
          def.trigger.baseProbPerTick *
            probScale *
            ocRiskMult *
            modifiers.oomProbMultiplier,
        );

        let triggered = false;
        if (unit.ramUsedRatio >= guaranteedThreshold) {
          triggered = true;
        } else if (unit.ramUsedRatio >= swapThreshold) {
          triggered = rng() < oomProb;
        }

        if (triggered) {
          activeIncidents.push({
            id: `inc_${nextEntitySeq++}`,
            incidentId: 'inc_memory_leak_hang',
            targetHardwareId: unit.id,
            startedAtTick: tick,
            remainingTicks: null,
            trafficMultiplier: null,
            availabilitySum: 0,
            availabilitySamples: 0,
            watchdogTriggered: modifiers.watchdogPreDiagnoseOom,
            rootCause: 'OOM',
            isPowerOff: false,
            discoveredClues: modifiers.watchdogPreDiagnoseOom ? ['top'] : [],
            symptomText: def.symptomText,
          });
          cooldowns.inc_memory_leak_hang = scaleCooldown(
            def.trigger.cooldownTicks,
          );
          globalIncidentCooldownTicks = Math.max(
            globalIncidentCooldownTicks,
            scaleCooldown(INCIDENT_CONFIG.globalCooldownTicksAfterResolution),
          );
          faultTriggeredThisTick = true;
          const logRes = appendLog(
            logs,
            nextLogId,
            maxLogEntries,
            tick,
            'ERR',
            unit.hostname,
            `${def.symptomText} — intermittent throughput (run diagnostics)`,
          );
          logs = logRes.logs;
          nextLogId = logRes.nextLogId;
          break;
        }
      }
    }
  }

  // Re-derive hardware statuses immediately after any new/cleared incidents
  const isThermalThrottling =
    !room.thermalShutdownActive && thermalBand.id === 'throttling';
  hardware = hardware.map((unit) => ({
    ...unit,
    status: deriveHardwareStatus(
      unit,
      activeIncidents,
      room.thermalShutdownActive,
      isThermalThrottling,
      room.isBreakerTripped,
    ),
  }));

  return {
    activeIncidents,
    incidentCooldowns: cooldowns,
    globalIncidentCooldownTicks,
    hardware,
    reputationDelta,
    nextEntitySeq,
    logs,
    nextLogId,
  };
}
