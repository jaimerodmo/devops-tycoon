import {
  ACHIEVEMENTS_BY_ID,
  ALL_RUNBOOK_IDS,
  BAILOUT_CONFIG,
  BURNOUT_CONFIG,
  COMPUTE_RESOURCE_CONFIG,
  CONTRACTS_BY_ID,
  CONTRACTS_CONFIG,
  CREW_ROLES_BY_ID,
  DEFAULT_DIFFICULTY_ID,
  DIFFICULTY_PROFILES_BY_ID,
  ECONOMY_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  ERA3_UNLOCK_REQUIREMENT,
  ERA4_UNLOCK_REQUIREMENT,
  GRID_TIERS_BY_ID,
  HARDWARE_BY_ID,
  IAC_BLUEPRINT_CONFIG,
  INCIDENT_CONFIG,
  INCIDENT_FIX_BY_ROOT_CAUSE,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  ONBOARDING_STEP_ORDER,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  RACK_ARCHITECTURE_CONFIG,
  RACK_CABINETS_BY_ID,
  ROOM_WINGS_BY_ID,
  RUNBOOKS_BY_ID,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  SPRINT_OKRS_BY_ID,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type {
  HardwareId,
  IncidentId,
  PostmortemTriggerKind,
  RoomExpansionLevel,
  RoomTier,
  RoomWingId,
} from '../data/index.ts';
import { evaluateAchievementsStep } from './achievements.ts';
import {
  createActiveContractFromTemplate,
  rollContractOffers,
} from './contracts.ts';
import { getMaxCrewSlots } from './crew.ts';
import {
  appendFeedback,
  appendLog,
  computeCampusCapacity,
  computeEra2Progress,
  computeEraProgress,
  computeRoomResourceUsage,
  createHardwareInstance,
  createRackCabinetInstance,
  deriveHardwareStatus,
  findRackForHardware,
  formatHostname,
  getBurnoutBand,
  getDerivedModifiers,
  getNextPurchasableWings,
  getOverclockProfile,
  getPrestigeBonuses,
  getRoomTierConfig,
  getThermalBand,
  isHardwareOperational,
  normalizeUnlockedWings,
  syncRacksUsage,
} from './modifiers.ts';
import { evaluateOfflineHandover } from './offline.ts';
import { pickNextOkr } from './okrs.ts';
import { markOnboardingStepCompleted } from './onboarding.ts';
import {
  maybeQueuePostmortem,
  resolvePostmortemTakeaway,
} from './postmortems.ts';
import {
  getGridTierDefinition,
  getNextGridTierDefinition,
  isServerInEcoMode,
} from './power.ts';
import { nextPrngStep } from './prng.ts';
import { isRunbookUnlocked } from './runbooks.ts';
import { createInitialState } from './simulation.ts';
import type {
  ActiveIncident,
  ActiveWorldEvent,
  EngineerState,
  EngineerTask,
  GameAction,
  GameState,
  HardwareInstance,
  LogEntry,
  MaintenanceFeedback,
  PendingDelivery,
  Rng,
  RoomState,
  TrafficState,
} from './types.ts';
import {
  deriveTariffPeriodFromMultiplier,
  getEffectiveHardwarePrice,
} from './worldEvents.ts';

function buildUsageOptions(
  room: RoomState,
  activeWorldEvent: Pick<ActiveWorldEvent, 'electricityMultiplier'>,
) {
  return {
    temperatureC: room.temperatureC,
    roomEcoModeActive: room.ecoModeActive,
    gridTierId: room.gridTierId,
    tariffMultiplier: activeWorldEvent.electricityMultiplier,
    isBreakerTripped: room.isBreakerTripped,
  };
}

function applyUsageToRoom(
  room: RoomState,
  usage: ReturnType<typeof computeRoomResourceUsage>,
  activeWorldEvent?: Pick<ActiveWorldEvent, 'electricityMultiplier'>,
): RoomState {
  const electricityMultiplier =
    activeWorldEvent?.electricityMultiplier ?? room.tariffMultiplier;
  return {
    ...room,
    maxRackUnits: usage.maxRackUnits,
    usedRackUnits: usage.usedRackUnits,
    pendingRackUnits: usage.pendingRackUnits,
    maxPowerWatts: usage.contractedGridWatts,
    contractedGridWatts: usage.contractedGridWatts,
    installedMaxWatts: usage.installedMaxWatts,
    overprovisionRatio: usage.overprovisionRatio,
    gridFixedCostPerTick: usage.gridFixedCostPerTick,
    pue: usage.pue,
    itAndCoolingWatts: usage.itAndCoolingWatts,
    currentPowerWatts: usage.currentPowerWatts,
    totalPowerWatts: usage.currentPowerWatts,
    pendingPowerWatts: usage.pendingPowerWatts,
    powerLoadRatio: usage.powerLoadRatio,
    powerOverloadActive: usage.powerOverloadActive,
    upsBatteryWh: usage.upsBatteryWh,
    upsBatteryCapacityWh: usage.upsBatteryCapacityWh,
    upsBatteryPercent: usage.upsBatteryPercent,
    tariffMultiplier: electricityMultiplier,
    tariffPeriod: deriveTariffPeriodFromMultiplier(electricityMultiplier),
  };
}

function rejectAction(
  state: GameState,
  action: GameAction,
  reason: string,
  terminalOutput?: string,
): GameState {
  return {
    ...state,
    lastActionResult: {
      accepted: false,
      actionType: action.type,
      tick: state.tick,
      reason,
      ...(terminalOutput !== undefined ? { terminalOutput } : {}),
    },
  };
}

function acceptAction(
  state: GameState,
  action: GameAction,
  terminalOutput?: string,
): GameState {
  return {
    ...state,
    lastActionResult: {
      accepted: true,
      actionType: action.type,
      tick: state.tick,
      ...(terminalOutput !== undefined ? { terminalOutput } : {}),
    },
  };
}

function isEngineerAvailable(engineer: EngineerState): string | null {
  if (engineer.lockoutRemainingTicks > 0) {
    return 'Engineer is currently in burnout lockout';
  }
  if (engineer.activeTask !== null) {
    return `Engineer is busy with task: ${engineer.activeTask.label}`;
  }
  return null;
}

function applyManualBurnoutCost(
  engineer: EngineerState,
  tick: number,
  rawCost: number,
): {
  readonly engineer: EngineerState;
  readonly collapsed: boolean;
  readonly durationMultiplier: number;
} {
  const currentBand = getBurnoutBand(
    engineer.burnout,
    engineer.lockoutRemainingTicks,
  );
  const inComboWindow =
    engineer.lastManualActionTick !== null &&
    tick - engineer.lastManualActionTick <= BURNOUT_CONFIG.comboWindowTicks;
  const effectiveCost =
    rawCost * (inComboWindow ? BURNOUT_CONFIG.comboStressMultiplier : 1.0);
  const nextBurnout = Math.min(
    BURNOUT_CONFIG.maxBurnout,
    engineer.burnout + effectiveCost,
  );

  if (nextBurnout >= BURNOUT_CONFIG.maxBurnout) {
    return {
      engineer: {
        ...engineer,
        burnout: BURNOUT_CONFIG.maxBurnout,
        stateId: 'lockout',
        lastManualActionTick: tick,
        lockoutRemainingTicks: BURNOUT_CONFIG.lockoutDurationTicks,
        activeTask: null,
      },
      collapsed: true,
      durationMultiplier: currentBand.actionDurationMultiplier,
    };
  }

  const nextBand = getBurnoutBand(nextBurnout, 0);
  return {
    engineer: {
      ...engineer,
      burnout: nextBurnout,
      stateId: nextBand.id,
      lastManualActionTick: tick,
    },
    collapsed: false,
    durationMultiplier: currentBand.actionDurationMultiplier,
  };
}

/**
 * Validates and applies a player GameAction to GameState, returning a new immutable GameState.
 * Evaluates DevOps achievements atomically on every state transition.
 */
export function applyAction(state: GameState, action: GameAction): GameState {
  const next = applyActionCore(state, action);
  if (next === state) return state;

  const achRes = evaluateAchievementsStep(state, next);
  let logs = next.logs;
  let nextLogId = next.nextLogId;
  for (const id of achRes.newlyUnlockedIds) {
    const def = ACHIEVEMENTS_BY_ID[id];
    const logRes = appendLog(
      logs,
      nextLogId,
      next.maxLogEntries,
      next.tick,
      'INFO',
      'system',
      `🏆 Logro desbloqueado: ${def.title} (+${def.points} pts)`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  return {
    ...next,
    achievements: achRes.achievements,
    logs,
    nextLogId,
  };
}

function applyActionCore(state: GameState, action: GameAction): GameState {
  // Speed & pause controls
  if (action.type === 'SET_SPEED') {
    if (state.status === 'game_over' || state.status === 'era_2_unlocked') {
      return rejectAction(state, action, `Cannot change speed in ${state.status}`);
    }
    if (state.financialCrisis.active && action.speed > 0) {
      return rejectAction(
        state,
        action,
        'Resuelve el Comité de Crisis Financiera antes de reanudar la simulación',
      );
    }
    const allowed = SIMULATION_CONFIG.speedMultipliers.includes(action.speed);
    if (!allowed) {
      return rejectAction(state, action, `Unsupported speed: ${action.speed}`);
    }
    const nextStatus = action.speed === 0 ? 'paused' : 'running';
    return acceptAction(
      {
        ...state,
        speed: action.speed,
        status: nextStatus,
      },
      action,
    );
  }

  if (action.type === 'PAUSE') {
    if (state.status !== 'running') {
      return rejectAction(state, action, `Cannot pause when status is ${state.status}`);
    }
    return acceptAction({ ...state, status: 'paused', speed: 0 }, action);
  }

  if (action.type === 'RESUME') {
    if (state.financialCrisis.active) {
      return rejectAction(
        state,
        action,
        'Resuelve el Comité de Crisis Financiera antes de reanudar la simulación',
      );
    }
    if (state.status !== 'paused') {
      return rejectAction(state, action, `Cannot resume when status is ${state.status}`);
    }
    return acceptAction(
      { ...state, status: 'running', speed: state.speed === 0 ? 1 : state.speed },
      action,
    );
  }

  // Gameplay actions are disabled once the run has ended
  if (state.status === 'game_over' || state.status === 'era_2_unlocked') {
    return rejectAction(
      state,
      action,
      `Simulation is finalized (${state.status})`,
    );
  }

  const modifiers = getDerivedModifiers(state.research.completedTechIds);
  const roomTierConfig = getRoomTierConfig(
    state.room.roomTier,
    state.currentEra,
    modifiers.minRoomTier,
  );
  const campusCap = computeCampusCapacity(state.room.unlockedWings);

  switch (action.type) {
    case 'BUY_RACK_CABINET': {
      const cabinetId =
        action.cabinetId ?? RACK_ARCHITECTURE_CONFIG.defaultCabinetId;
      const cabinetSpec = RACK_CABINETS_BY_ID[cabinetId];
      if (!cabinetSpec) {
        return rejectAction(
          state,
          action,
          `Unknown rack cabinet id: ${cabinetId}`,
        );
      }

      const maxCabinets = campusCap.maxCabinets;
      if (state.racks.length >= maxCabinets) {
        const expandHint =
          campusCap.wingCount < 4
            ? ' Desbloquea un Ala adyacente en el mapa o en Tienda.'
            : '';
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'WARN',
          'shop',
          `Límite de armarios alcanzado (máx. ${maxCabinets} armarios en ${campusCap.wingCount} ala(s)).${expandHint}`,
        );
        return rejectAction(
          { ...state, logs: logRes.logs, nextLogId: logRes.nextLogId },
          action,
          `Max rack cabinets reached (${maxCabinets})`,
        );
      }

      const effectiveCabinetCost = getEffectiveHardwarePrice(
        cabinetSpec.purchaseCost,
        state.activeWorldEvent,
      );
      if (state.money < effectiveCabinetCost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${effectiveCabinetCost})`,
        );
      }

      const newRack = createRackCabinetInstance(
        cabinetId,
        state.nextEntitySeq,
        state.tick,
      );
      const racks = syncRacksUsage(
        [...state.racks, newRack],
        state.hardware,
        state.pendingDeliveries,
      );
      const updatedUsage = computeRoomResourceUsage(
        state.hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'shop',
        `Installed ${cabinetSpec.name} (${newRack.name}, -$$${effectiveCabinetCost})`.replace(
          '-$$',
          '-$',
        ),
      );

      return acceptAction(
        {
          ...state,
          money: state.money - effectiveCabinetCost,
          totalPowerWatts: updatedUsage.currentPowerWatts,
          maxPowerWatts: updatedUsage.contractedGridWatts,
          energyCostPerTick: updatedUsage.energyCostPerTick,
          nextEntitySeq: state.nextEntitySeq + 1,
          racks,
          room: applyUsageToRoom(state.room, updatedUsage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: updatedUsage.energyCostPerTick,
            totalCapexSpent:
              state.economy.totalCapexSpent + effectiveCabinetCost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'SELL_RACK_CABINET': {
      const targetRack = state.racks.find((r) => r.id === action.rackId);
      if (!targetRack) {
        return rejectAction(state, action, `Rack cabinet not found: ${action.rackId}`);
      }
      if (state.racks.length <= 1) {
        return rejectAction(
          state,
          action,
          'No puedes desmantelar el último armario 10U del CPD',
        );
      }
      const hasInstalled = state.hardware.some((u) => u.rackId === targetRack.id);
      const hasPending = state.pendingDeliveries.some(
        (d) => d.targetRackId === targetRack.id,
      );
      if (hasInstalled || hasPending) {
        return rejectAction(
          state,
          action,
          `Vacía ${targetRack.name} (equipos y envíos pendientes) antes de vender el armario`,
        );
      }

      const cabinetSpec = RACK_CABINETS_BY_ID[targetRack.cabinetId];
      const refund = Math.round(
        cabinetSpec.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
      );
      const racks = syncRacksUsage(
        state.racks.filter((r) => r.id !== targetRack.id),
        state.hardware,
        state.pendingDeliveries,
      );
      const updatedUsage = computeRoomResourceUsage(
        state.hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'shop',
        `Desmantelado ${targetRack.name} (+$${refund} salvamento)`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money + refund,
          totalPowerWatts: updatedUsage.currentPowerWatts,
          maxPowerWatts: updatedUsage.contractedGridWatts,
          energyCostPerTick: updatedUsage.energyCostPerTick,
          racks,
          room: applyUsageToRoom(state.room, updatedUsage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: updatedUsage.energyCostPerTick,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'BUY_POWER_ZONE_UPGRADE': {
      const techId = POWER_ZONE_CONFIG.upgradeTechId;
      if (
        state.room.powerZoneUnlocked ||
        state.research.completedTechIds.includes(techId)
      ) {
        return rejectAction(
          state,
          action,
          'Zona de Energía / SAI de Suelo ya desbloqueada',
        );
      }

      const isResearchingSameTech =
        state.research.activeResearch?.techId === techId;
      const alreadyPaidCredit = isResearchingSameTech
        ? (TECH_BY_ID[techId]?.moneyCost ?? 0)
        : 0;
      const cost = Math.max(0, POWER_ZONE_CONFIG.unlockCost - alreadyPaidCredit);
      if (state.money < cost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${cost})`,
        );
      }

      const completedTechIds = [...state.research.completedTechIds, techId];
      const activeResearch = isResearchingSameTech
        ? null
        : state.research.activeResearch;

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'shop',
        `Desbloqueada Zona de Energía / SAI de Suelo (-$${cost}) — SAIs de suelo (0U) habilitados`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        'Zona Energía OK (0U)',
        'success',
      );

      return acceptAction(
        {
          ...state,
          money: state.money - cost,
          room: {
            ...state.room,
            powerZoneUnlocked: true,
          },
          research: {
            completedTechIds,
            activeResearch,
          },
          economy: {
            ...state.economy,
            totalCapexSpent: state.economy.totalCapexSpent + cost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'BUY_ROOM_WING':
    case 'BUY_ROOM_EXPANSION': {
      const currentWings = normalizeUnlockedWings(state.room.unlockedWings);
      const purchasable = getNextPurchasableWings(currentWings);
      const targetWingId: RoomWingId | null =
        action.type === 'BUY_ROOM_WING'
          ? action.wingId
          : (purchasable[0]?.id ?? null);

      if (!targetWingId) {
        return rejectAction(
          state,
          action,
          'El CPD ya tiene todas las alas desbloqueadas (Tier-IV completo)',
        );
      }
      const wingDef = ROOM_WINGS_BY_ID[targetWingId];
      if (!wingDef) {
        return rejectAction(
          state,
          action,
          `Ala desconocida: ${String(targetWingId)}`,
        );
      }
      if (currentWings.includes(targetWingId)) {
        return rejectAction(
          state,
          action,
          `${wingDef.name} ya está desbloqueada`,
        );
      }
      const missingPrereq = wingDef.prerequisites.find(
        (prereq) => !currentWings.includes(prereq),
      );
      if (missingPrereq) {
        return rejectAction(
          state,
          action,
          `Requiere desbloquear antes ${ROOM_WINGS_BY_ID[missingPrereq].name}`,
        );
      }
      const cost = wingDef.purchaseCost;
      if (state.money < cost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${cost})`,
        );
      }
      const nextWings: readonly RoomWingId[] = [...currentWings, targetWingId];
      const nextLevel = Math.min(3, nextWings.length - 1) as RoomExpansionLevel;
      const nextCap = computeCampusCapacity(nextWings);
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'shop',
        `${wingDef.name} desbloqueada (-$${cost}) — ${nextCap.maxCabinets} racks, ${nextCap.maxCoolingSlots} A/C, ${nextCap.maxFloorUps} SAIs`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        `+${wingDef.shortName}!`,
        'success',
      );
      return acceptAction(
        {
          ...state,
          money: state.money - cost,
          room: {
            ...state.room,
            roomExpansionLevel: nextLevel,
            unlockedWings: nextWings,
          },
          economy: {
            ...state.economy,
            totalCapexSpent: state.economy.totalCapexSpent + cost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'BUY_SERVER':
    case 'BUY_HARDWARE': {
      const item = HARDWARE_BY_ID[action.hardwareId];
      if (!item) {
        return rejectAction(
          state,
          action,
          `Unknown hardware id: ${action.hardwareId}`,
        );
      }

      const powerZoneReady =
        state.room.powerZoneUnlocked ||
        state.research.completedTechIds.includes(
          POWER_ZONE_CONFIG.upgradeTechId,
        );

      if (item.mountType === 'power_zone' && !powerZoneReady) {
        const warnMsg =
          'Zona de Energía bloqueada: compra la mejora "Zona de Energía / SAI de Suelo" primero';
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'WARN',
          'shop',
          warnMsg,
        );
        return rejectAction(
          { ...state, logs: logRes.logs, nextLogId: logRes.nextLogId },
          action,
          warnMsg,
        );
      }

      if (
        item.requiredTechId !== null &&
        !state.research.completedTechIds.includes(item.requiredTechId) &&
        !(
          item.requiredTechId === POWER_ZONE_CONFIG.upgradeTechId &&
          powerZoneReady
        )
      ) {
        return rejectAction(
          state,
          action,
          `Requires tech ${item.requiredTechId}`,
        );
      }

      const effectiveCost = getEffectiveHardwarePrice(
        item.purchaseCost,
        state.activeWorldEvent,
      );
      if (state.money < effectiveCost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${effectiveCost})`,
        );
      }

      if (
        item.specs.kind === 'compute' &&
        item.mountType === 'floor' &&
        item.specs.maxUnitsInRoom !== undefined
      ) {
        const maxFloorTowers = campusCap.maxFloorTowers;
        const existingFloorCompute =
          state.hardware.filter((u) => u.hardwareId === item.id).length +
          state.pendingDeliveries.filter((d) => d.hardwareId === item.id).length;
        if (existingFloorCompute >= maxFloorTowers) {
          return rejectAction(
            state,
            action,
            `Sin baldosas de suelo libres (máx. ${maxFloorTowers} ${item.name} en sala)`,
          );
        }
      }

      if (item.specs.kind === 'cooling') {
        const maxCoolingSlots = campusCap.maxCoolingSlots;
        const existingCooling =
          state.hardware.filter((u) => u.category === 'cooling').length +
          state.pendingDeliveries.filter(
            (d) => HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
          ).length;
        if (existingCooling >= maxCoolingSlots) {
          return rejectAction(
            state,
            action,
            `Cooling room capacity reached (max ${maxCoolingSlots})`,
          );
        }
      }

      if (
        item.specs.kind === 'network' &&
        item.specs.networkRole === 'perimeter' &&
        item.specs.maxUnitsInRoom !== undefined
      ) {
        const maxPerimeter = campusCap.maxFirewalls;
        const existingPerimeter =
          state.hardware.filter((u) => u.hardwareId === item.id).length +
          state.pendingDeliveries.filter((d) => d.hardwareId === item.id)
            .length;
        if (existingPerimeter >= maxPerimeter) {
          return rejectAction(
            state,
            action,
            `Límite de Firewall Perimetral alcanzado (máx. ${maxPerimeter})`,
          );
        }
      }

      if (item.mountType === 'power_zone') {
        const maxFloorUps = campusCap.maxFloorUps;
        const existingFloorUps =
          state.hardware.filter(
            (u) => HARDWARE_BY_ID[u.hardwareId].mountType === 'power_zone',
          ).length +
          state.pendingDeliveries.filter(
            (d) => HARDWARE_BY_ID[d.hardwareId].mountType === 'power_zone',
          ).length;
        if (existingFloorUps >= maxFloorUps) {
          return rejectAction(
            state,
            action,
            `Zona de Energía llena (máx. ${maxFloorUps} SAIs de suelo)`,
          );
        }
      }

      const syncedRacks = syncRacksUsage(
        state.racks,
        state.hardware,
        state.pendingDeliveries,
      );
      let targetRackId: string | null = null;
      if (item.mountType === 'rack_tor') {
        const assignedRack = findRackForHardware(
          syncedRacks,
          item.id,
          action.rackId,
        );
        if (!assignedRack) {
          const warnMsg =
            'Sin bahía ToR libre (1U): compra un Armario 10U o retira un Switch ToR existente';
          const logRes = appendLog(
            state.logs,
            state.nextLogId,
            state.maxLogEntries,
            state.tick,
            'WARN',
            'shop',
            warnMsg,
          );
          return rejectAction(
            { ...state, logs: logRes.logs, nextLogId: logRes.nextLogId },
            action,
            warnMsg,
          );
        }
        targetRackId = assignedRack.id;
      } else if (item.mountType === 'rack') {
        const assignedRack = findRackForHardware(
          syncedRacks,
          item.id,
          action.rackId,
        );
        if (!assignedRack) {
          const warnMsg =
            'Sin espacio en racks (9U inferiores): compra un Armario 10U o libera Us';
          const logRes = appendLog(
            state.logs,
            state.nextLogId,
            state.maxLogEntries,
            state.tick,
            'WARN',
            'shop',
            warnMsg,
          );
          return rejectAction(
            { ...state, logs: logRes.logs, nextLogId: logRes.nextLogId },
            action,
            warnMsg,
          );
        }
        targetRackId = assignedRack.id;
      }

      const deliveryId = `del_${state.nextEntitySeq}`;
      const pendingDeliveries: readonly PendingDelivery[] = [
        ...state.pendingDeliveries,
        {
          id: deliveryId,
          hardwareId: item.id,
          status: 'IN_TRANSIT',
          targetRackId,
          orderedAtTick: state.tick,
          totalDeliveryTicks: item.deliveryTicks,
          remainingTicks: item.deliveryTicks,
          totalInstallTicks: item.installTicks,
          remainingInstallTicks: item.installTicks,
          paidCost: effectiveCost,
        },
      ];

      const racks = syncRacksUsage(
        syncedRacks,
        state.hardware,
        pendingDeliveries,
      );
      const updatedUsage = computeRoomResourceUsage(
        state.hardware,
        pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const rackSuffix = targetRackId !== null ? ` -> ${targetRackId}` : '';
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'shop',
        `Ordered ${item.name}${rackSuffix} (-$${effectiveCost}, ETA ${item.deliveryTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money - effectiveCost,
          totalPowerWatts: updatedUsage.currentPowerWatts,
          maxPowerWatts: updatedUsage.contractedGridWatts,
          energyCostPerTick: updatedUsage.energyCostPerTick,
          nextEntitySeq: state.nextEntitySeq + 1,
          racks,
          pendingDeliveries,
          room: applyUsageToRoom(state.room, updatedUsage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: updatedUsage.energyCostPerTick,
            totalCapexSpent: state.economy.totalCapexSpent + effectiveCost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'INSTALL_HARDWARE': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }

      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target) {
        return rejectAction(state, action, 'Hardware instance not found');
      }
      if (target.status !== 'AWAITING_INSTALL') {
        return rejectAction(
          state,
          action,
          `Hardware ${target.hostname} is not awaiting installation`,
        );
      }

      const item = HARDWARE_BY_ID[target.hardwareId];

      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        item.installBurnoutCost,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse during installation! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }

      const scaledTicks = Math.max(
        1,
        Math.ceil(item.installTicks * burnoutRes.durationMultiplier),
      );
      const task: EngineerTask = {
        kind: 'install_hardware',
        label: `Install ${target.hostname}`,
        targetHardwareId: target.id,
        targetIncidentId: null,
        startedAtTick: state.tick,
        baseDurationTicks: item.installTicks,
        totalTicks: scaledTicks,
        remainingTicks: scaledTicks,
        hasRetried: false,
      };

      const hardware = state.hardware.map((u) =>
        u.id === target.id ? { ...u, status: 'INSTALLING' as const } : u,
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        `Installing ${item.name} (${scaledTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          hardware,
          engineer: {
            ...burnoutRes.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'START_INSTALL_DELIVERY': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'WARN',
          'engineer',
          busyReason,
        );
        return rejectAction(
          { ...state, logs: logRes.logs, nextLogId: logRes.nextLogId },
          action,
          busyReason,
        );
      }

      const target = state.pendingDeliveries.find(
        (d) => d.id === action.deliveryId,
      );
      if (!target) {
        return rejectAction(state, action, 'Delivery not found');
      }
      if (target.status === 'IN_TRANSIT') {
        return rejectAction(state, action, 'Delivery is still in transit');
      }
      if (target.status === 'INSTALLING') {
        return rejectAction(
          state,
          action,
          'Delivery is already being installed',
        );
      }
      if (target.status !== 'DELIVERED_AT_DOOR') {
        return rejectAction(
          state,
          action,
          'Delivery is not awaiting installation at the CPD door',
        );
      }

      const item = HARDWARE_BY_ID[target.hardwareId];

      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        item.installBurnoutCost,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse during installation! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }

      const scaledTicks = Math.max(
        1,
        Math.ceil(item.installTicks * burnoutRes.durationMultiplier),
      );
      const task: EngineerTask = {
        kind: 'install_hardware',
        label: `Install ${item.name}`,
        targetHardwareId: null,
        targetDeliveryId: target.id,
        targetIncidentId: null,
        startedAtTick: state.tick,
        baseDurationTicks: item.installTicks,
        totalTicks: scaledTicks,
        remainingTicks: scaledTicks,
        hasRetried: false,
      };

      const pendingDeliveries = state.pendingDeliveries.map((d) =>
        d.id === target.id
          ? {
              ...d,
              status: 'INSTALLING' as const,
              totalInstallTicks: scaledTicks,
              remainingInstallTicks: scaledTicks,
            }
          : d,
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'logistics',
        `Installing ${item.name} (${scaledTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          pendingDeliveries,
          engineer: {
            ...burnoutRes.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'CANCEL_DELIVERY': {
      const target = state.pendingDeliveries.find(
        (d) => d.id === action.deliveryId,
      );
      if (!target) {
        return rejectAction(state, action, 'Delivery not found');
      }
      if (
        target.status === 'INSTALLING' ||
        state.engineer.activeTask?.targetDeliveryId === target.id
      ) {
        return rejectAction(
          state,
          action,
          'Cannot cancel delivery while installation is in progress',
        );
      }
      if (target.status === 'INSTALLED') {
        return rejectAction(state, action, 'Delivery is already installed');
      }

      const item = HARDWARE_BY_ID[target.hardwareId];
      const refundAmount = target.paidCost ?? item.purchaseCost;
      const pendingDeliveries = state.pendingDeliveries.filter(
        (d) => d.id !== target.id,
      );
      const racks = syncRacksUsage(
        state.racks,
        state.hardware,
        pendingDeliveries,
      );
      const usage = computeRoomResourceUsage(
        state.hardware,
        pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'shop',
        `Cancelled ${item.name} order (+$${refundAmount} refunded)`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money + refundAmount,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          racks,
          pendingDeliveries,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
            totalCapexSpent: Math.max(
              0,
              state.economy.totalCapexSpent - refundAmount,
            ),
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'SELL_HARDWARE': {
      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target) {
        return rejectAction(state, action, 'Hardware instance not found');
      }
      if (
        state.engineer.activeTask?.targetHardwareId === target.id ||
        target.status === 'INSTALLING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot sell ${target.hostname} while engineer is working on it`,
        );
      }

      const item = HARDWARE_BY_ID[target.hardwareId];
      const salvageRate =
        state.economy.restructuringBoostRemainingTicks > 0
          ? BAILOUT_CONFIG.restructuringSalvageRate
          : ECONOMY_CONFIG.salvageRefundRate;
      const refund = item.purchaseCost * salvageRate;

      // Anti-softlock guard: prevent selling the sole Perimeter FW or sole ToR switch without replacement funds
      if (item.specs.kind === 'network') {
        if (item.specs.networkRole === 'perimeter') {
          const otherPerimeters = state.hardware.filter(
            (u) =>
              u.id !== target.id &&
              HARDWARE_BY_ID[u.hardwareId].specs.kind === 'network' &&
              (HARDWARE_BY_ID[u.hardwareId].specs as { readonly networkRole: string })
                .networkRole === 'perimeter',
          );
          const pendingPerimeters = state.pendingDeliveries.filter(
            (d) =>
              HARDWARE_BY_ID[d.hardwareId].specs.kind === 'network' &&
              (HARDWARE_BY_ID[d.hardwareId].specs as { readonly networkRole: string })
                .networkRole === 'perimeter',
          );
          const minReplaceCost = getEffectiveHardwarePrice(
            HARDWARE_BY_ID.hw_firewall_edge.purchaseCost,
            state.activeWorldEvent,
          );
          if (
            otherPerimeters.length === 0 &&
            pendingPerimeters.length === 0 &&
            state.money + refund < minReplaceCost
          ) {
            return rejectAction(
              state,
              action,
              `Protección anti-bloqueo: no puedes vender tu único Firewall sin fondos para reponerlo ($${minReplaceCost})`,
            );
          }
        } else if (item.specs.networkRole === 'tor') {
          const otherTors = state.hardware.filter(
            (u) =>
              u.id !== target.id &&
              HARDWARE_BY_ID[u.hardwareId].specs.kind === 'network' &&
              (HARDWARE_BY_ID[u.hardwareId].specs as { readonly networkRole: string })
                .networkRole === 'tor',
          );
          const pendingTors = state.pendingDeliveries.filter(
            (d) =>
              HARDWARE_BY_ID[d.hardwareId].specs.kind === 'network' &&
              (HARDWARE_BY_ID[d.hardwareId].specs as { readonly networkRole: string })
                .networkRole === 'tor',
          );
          const hasFloorCompute = state.hardware.some(
            (u) => u.category === 'compute' && u.rackId === null,
          );
          const hasRackedCompute = state.hardware.some(
            (u) => u.category === 'compute' && u.rackId !== null,
          );
          const minReplaceCost = getEffectiveHardwarePrice(
            HARDWARE_BY_ID.hw_switch_basic.purchaseCost,
            state.activeWorldEvent,
          );
          if (
            otherTors.length === 0 &&
            pendingTors.length === 0 &&
            hasRackedCompute &&
            !hasFloorCompute &&
            state.money + refund < minReplaceCost
          ) {
            return rejectAction(
              state,
              action,
              `Protección anti-bloqueo: no puedes vender tu único Switch ToR sin fondos para reponerlo ($${minReplaceCost})`,
            );
          }
        }
      }

      const hardware = state.hardware.filter((u) => u.id !== target.id);
      const activeIncidents = state.activeIncidents.filter(
        (inc) => inc.targetHardwareId !== target.id,
      );
      const racks = syncRacksUsage(
        state.racks,
        hardware,
        state.pendingDeliveries,
      );
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        target.hostname,
        `Decommissioned ${item.name} (+$${refund.toFixed(0)} salvage)`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money + refund,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          racks,
          hardware,
          activeIncidents,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'TOGGLE_HARDWARE_POWER': {
      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target) {
        return rejectAction(state, action, 'Hardware instance not found');
      }
      if (
        target.category === 'compute' &&
        target.powerToggleCooldownRemaining > 0
      ) {
        return rejectAction(
          state,
          action,
          `Power toggle cooldown active (${target.powerToggleCooldownRemaining}t remaining)`,
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING' ||
        target.status === 'OFFLINE_BROKEN' ||
        target.status === 'OFFLINE_FAULT' ||
        target.status === 'REBOOTING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot toggle power when status is ${target.status}`,
        );
      }

      const cooldownTicks =
        target.category === 'compute'
          ? POWER_CONFIG.serverPowerToggleCooldownTicks
          : 0;
      let hardware: readonly HardwareInstance[];
      let message: string;

      if (target.status === 'OFFLINE_MANUAL' || !target.isPoweredOn) {
        if (state.room.isBreakerTripped) {
          return rejectAction(
            state,
            action,
            'Cannot power on hardware while electrical breaker is tripped',
          );
        }

        const thermalBand = getThermalBand(
          state.room.temperatureC,
          state.room.thermalShutdownActive,
        );
        const isThrottling =
          !state.room.thermalShutdownActive && thermalBand.id === 'throttling';

        hardware = state.hardware.map((u) => {
          if (u.id !== target.id) return u;
          const powered = {
            ...u,
            isPoweredOn: true,
            status: 'ONLINE' as const,
            powerToggleCooldownRemaining: cooldownTicks,
          };
          return {
            ...powered,
            status: deriveHardwareStatus(
              powered,
              state.activeIncidents,
              state.room.thermalShutdownActive,
              isThrottling,
              state.room.isBreakerTripped,
            ),
          };
        });
        message = 'Powered on';
      } else {
        hardware = state.hardware.map((u) =>
          u.id === target.id
            ? {
                ...u,
                isPoweredOn: false,
                status: 'OFFLINE_MANUAL' as const,
                effectiveRps: 0,
                servedRps: 0,
                dropped503Rps: 0,
                cpuLoadRatio: 0,
                powerToggleCooldownRemaining: cooldownTicks,
              }
            : u,
        );
        message = 'Powered off manually';
      }

      const racks = syncRacksUsage(
        state.racks,
        hardware,
        state.pendingDeliveries,
      );
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        message,
      );

      const nextOnboarding =
        target.category === 'compute'
          ? markOnboardingStepCompleted(state.onboarding, 'step_power_oc')
          : state.onboarding;

      return acceptAction(
        {
          ...state,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          racks,
          hardware,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          onboarding: nextOnboarding,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'TOGGLE_SERVER_POWER': {
      const target = state.hardware.find((u) => u.id === action.nodeId);
      if (!target) {
        return rejectAction(state, action, 'Server instance not found');
      }
      if (target.category !== 'compute') {
        return rejectAction(
          state,
          action,
          `${target.hostname} is not a compute server`,
        );
      }
      if (target.powerToggleCooldownRemaining > 0) {
        return rejectAction(
          state,
          action,
          `Power toggle cooldown active (${target.powerToggleCooldownRemaining}t remaining)`,
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING' ||
        target.status === 'OFFLINE_BROKEN' ||
        target.status === 'OFFLINE_FAULT' ||
        target.status === 'REBOOTING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot toggle server power when status is ${target.status}`,
        );
      }

      const currentlyOn =
        target.isPoweredOn && target.status !== 'OFFLINE_MANUAL';
      const nextPoweredOn =
        action.enabled !== undefined ? action.enabled : !currentlyOn;

      if (nextPoweredOn && state.room.isBreakerTripped) {
        return rejectAction(
          state,
          action,
          'Cannot power on server while electrical breaker is tripped',
        );
      }

      if (nextPoweredOn === currentlyOn) {
        return rejectAction(
          state,
          action,
          `${target.hostname} is already ${nextPoweredOn ? 'ON' : 'OFF'}`,
        );
      }

      const cooldownTicks = POWER_CONFIG.serverPowerToggleCooldownTicks;
      let hardware: readonly HardwareInstance[];
      let message: string;

      if (nextPoweredOn) {
        const thermalBand = getThermalBand(
          state.room.temperatureC,
          state.room.thermalShutdownActive,
        );
        const isThrottling =
          !state.room.thermalShutdownActive && thermalBand.id === 'throttling';

        hardware = state.hardware.map((u) => {
          if (u.id !== target.id) return u;
          const powered = {
            ...u,
            isPoweredOn: true,
            status: 'ONLINE' as const,
            powerToggleCooldownRemaining: cooldownTicks,
          };
          return {
            ...powered,
            status: deriveHardwareStatus(
              powered,
              state.activeIncidents,
              state.room.thermalShutdownActive,
              isThrottling,
              state.room.isBreakerTripped,
            ),
          };
        });
        message = 'Servidor encendido (ON)';
      } else {
        hardware = state.hardware.map((u) =>
          u.id === target.id
            ? {
                ...u,
                isPoweredOn: false,
                status: 'OFFLINE_MANUAL' as const,
                effectiveRps: 0,
                servedRps: 0,
                dropped503Rps: 0,
                cpuLoadRatio: 0,
                powerToggleCooldownRemaining: cooldownTicks,
              }
            : u,
        );
        message = 'Servidor apagado manualmente (OFF · 0W / 0 RPS)';
      }

      const racks = syncRacksUsage(
        state.racks,
        hardware,
        state.pendingDeliveries,
      );
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        message,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'hardware',
        target.id,
        nextPoweredOn ? 'Power ON' : 'Power OFF (0W)',
        nextPoweredOn ? 'success' : 'info',
      );

      return acceptAction(
        {
          ...state,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          racks,
          hardware,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          onboarding: markOnboardingStepCompleted(
            state.onboarding,
            'step_power_oc',
          ),
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'SET_SERVER_OVERCLOCK': {
      if (action.tier !== 0 && action.tier !== 1 && action.tier !== 2) {
        return rejectAction(
          state,
          action,
          `Invalid overclock tier: ${String(action.tier)}`,
        );
      }
      const target = state.hardware.find((u) => u.id === action.nodeId);
      if (!target) {
        return rejectAction(state, action, 'Server instance not found');
      }
      if (target.category !== 'compute') {
        return rejectAction(
          state,
          action,
          `${target.hostname} is not a compute server`,
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING' ||
        target.status === 'OFFLINE_BROKEN' ||
        target.status === 'OFFLINE_FAULT' ||
        target.status === 'REBOOTING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot configure overclock when status is ${target.status}`,
        );
      }
      if (action.tier > 0) {
        if (!target.isPoweredOn || target.status === 'OFFLINE_MANUAL') {
          return rejectAction(
            state,
            action,
            `Cannot overclock powered-off server ${target.hostname}`,
          );
        }
        if (isServerInEcoMode(target, state.room.ecoModeActive, state.racks)) {
          return rejectAction(
            state,
            action,
            `Cannot overclock ${target.hostname} while Eco Mode is active`,
          );
        }
      }

      const hardware = state.hardware.map((u) =>
        u.id === target.id ? { ...u, overclockTier: action.tier } : u,
      );
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        state.racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const profile = getOverclockProfile(action.tier);
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        action.tier === 2 ? 'WARN' : 'INFO',
        target.hostname,
        `Overclock ajustado a ${profile.label} (${profile.rpsMultiplier.toFixed(2)}x RPS · ${profile.powerMultiplier.toFixed(2)}x W · ${profile.heatMultiplier.toFixed(2)}x Calor)`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'hardware',
        target.id,
        profile.label,
        action.tier === 0 ? 'info' : 'warning',
      );

      return acceptAction(
        {
          ...state,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          hardware,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          onboarding: markOnboardingStepCompleted(
            state.onboarding,
            'step_power_oc',
          ),
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'TOGGLE_AC_TURBO': {
      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target) {
        return rejectAction(state, action, 'Hardware instance not found');
      }
      if (target.category !== 'cooling') {
        return rejectAction(
          state,
          action,
          `${target.hostname} is not a cooling unit`,
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot toggle Turbo Mode while ${target.hostname} is ${target.status}`,
        );
      }

      const nextTurbo =
        action.enabled !== undefined ? action.enabled : !target.turboMode;
      const hardware = state.hardware.map((u) =>
        u.id === target.id ? { ...u, turboMode: nextTurbo } : u,
      );
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        state.racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        `Modo Turbo ${
          nextTurbo ? 'ACTIVADO (+40% frío / +60% W)' : 'DESACTIVADO'
        }`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'hardware',
        target.id,
        nextTurbo ? 'Turbo ON (+40% Frío)' : 'Turbo OFF',
        nextTurbo ? 'cooling' : 'info',
      );

      return acceptAction(
        {
          ...state,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          hardware,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'UPGRADE_COOLING_UNIT': {
      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target) {
        return rejectAction(state, action, 'Cooling unit not found');
      }
      if (target.category !== 'cooling') {
        return rejectAction(
          state,
          action,
          `${target.hostname} is not a cooling unit`,
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot upgrade ${target.hostname} while ${target.status}`,
        );
      }

      const targetItem = HARDWARE_BY_ID[action.targetHardwareId];
      if (!targetItem || targetItem.specs.kind !== 'cooling') {
        return rejectAction(
          state,
          action,
          `Invalid cooling upgrade target: ${action.targetHardwareId}`,
        );
      }
      if (
        targetItem.requiredTechId !== null &&
        !state.research.completedTechIds.includes(targetItem.requiredTechId)
      ) {
        return rejectAction(
          state,
          action,
          `Requires tech ${targetItem.requiredTechId}`,
        );
      }

      const currentItem = HARDWARE_BY_ID[target.hardwareId];
      if (targetItem.coolingCapacityUnits <= currentItem.coolingCapacityUnits) {
        return rejectAction(
          state,
          action,
          `${targetItem.name} is not a higher cooling tier than ${currentItem.name}`,
        );
      }

      const effectiveTargetCost = getEffectiveHardwarePrice(
        targetItem.purchaseCost,
        state.activeWorldEvent,
      );
      const salvageCredit = Math.round(
        currentItem.purchaseCost * ECONOMY_CONFIG.salvageRefundRate,
      );
      const upgradeCost = Math.max(0, effectiveTargetCost - salvageCredit);
      if (state.money < upgradeCost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${upgradeCost})`,
        );
      }

      const newHostname = formatHostname(targetItem.id, state.nextEntitySeq);
      const hardware = state.hardware.map((u) =>
        u.id === target.id
          ? {
              ...u,
              hardwareId: targetItem.id,
              hostname: newHostname,
              filterHealth: 100,
              maintenanceCooldownRemaining: 0,
              maintenanceBoostRemainingTicks: 0,
            }
          : u,
      );

      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        state.racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        newHostname,
        `Upgraded ${currentItem.name} -> ${targetItem.name} in wall slot (-$${upgradeCost} net after $${salvageCredit} salvage)`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'hardware',
        target.id,
        `Mejora ${targetItem.name}`,
        'cooling',
      );

      return acceptAction(
        {
          ...state,
          money: state.money - upgradeCost,
          nextEntitySeq: state.nextEntitySeq + 1,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          hardware,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
            totalCapexSpent: state.economy.totalCapexSpent + upgradeCost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'TOGGLE_ECO_MODE': {
      let racks = state.racks;
      let nextRoomEcoMode = state.room.ecoModeActive;
      let logMessage: string;

      if (action.rackId !== undefined) {
        const targetRack = state.racks.find((r) => r.id === action.rackId);
        if (!targetRack) {
          return rejectAction(
            state,
            action,
            `Rack cabinet not found: ${action.rackId}`,
          );
        }
        const nextRackEco =
          action.enabled !== undefined
            ? action.enabled
            : !targetRack.ecoModeActive;
        racks = state.racks.map((r) =>
          r.id === targetRack.id ? { ...r, ecoModeActive: nextRackEco } : r,
        );
        logMessage = `${targetRack.name}: Eco Mode ${
          nextRackEco ? 'ENABLED (-30% W / -25% RPS)' : 'DISABLED'
        }`;
      } else {
        nextRoomEcoMode =
          action.enabled !== undefined
            ? action.enabled
            : !state.room.ecoModeActive;
        logMessage = `Global Eco Mode ${
          nextRoomEcoMode ? 'ENABLED (-30% W / -25% RPS)' : 'DISABLED'
        }`;
      }

      const nextRoomBase: RoomState = {
        ...state.room,
        ecoModeActive: nextRoomEcoMode,
      };
      const usage = computeRoomResourceUsage(
        state.hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(nextRoomBase, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'power',
        logMessage,
      );

      return acceptAction(
        {
          ...state,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          racks,
          room: applyUsageToRoom(nextRoomBase, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'RESET_BREAKER': {
      if (!state.room.isBreakerTripped) {
        return rejectAction(state, action, 'Electrical breaker is not tripped');
      }

      const thermalBand = getThermalBand(
        state.room.temperatureC,
        state.room.thermalShutdownActive,
      );
      const isThrottling =
        !state.room.thermalShutdownActive && thermalBand.id === 'throttling';

      const hardware = state.hardware.map((u) => {
        if (u.status !== 'POWER_OUTAGE') return u;
        const restored = { ...u, status: 'ONLINE' as const };
        return {
          ...restored,
          status: deriveHardwareStatus(
            restored,
            state.activeIncidents,
            state.room.thermalShutdownActive,
            isThrottling,
            false,
          ),
        };
      });

      const racks = syncRacksUsage(
        state.racks,
        hardware,
        state.pendingDeliveries,
      );
      const resetRoomBase: RoomState = {
        ...state.room,
        isBreakerTripped: false,
        overloadTicks: 0,
        overloadCountdownTicks: 0,
        powerOverloadActive: false,
      };
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(resetRoomBase, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'power',
        'Main electrical breaker reset — power restored to CPD.',
      );

      const nextPostmortems = maybeQueuePostmortem({
        postmortems: state.postmortems,
        tick: state.tick,
        triggerKind: 'blackout_recovery',
        sourceLabel: 'Cuadro Eléctrico',
      });

      return acceptAction(
        {
          ...state,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          racks,
          hardware,
          room: applyUsageToRoom(resetRoomBase, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
          },
          postmortems: nextPostmortems,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'UPGRADE_GRID_TIER': {
      const currentTier = getGridTierDefinition(state.room.gridTierId);
      const targetTier =
        action.tierId !== undefined
          ? GRID_TIERS_BY_ID[action.tierId]
          : getNextGridTierDefinition(state.room.gridTierId);

      if (!targetTier) {
        return rejectAction(
          state,
          action,
          action.tierId !== undefined
            ? `Unknown grid tier id: ${action.tierId}`
            : 'Already at maximum contracted grid tier',
        );
      }

      if (targetTier.tier <= currentTier.tier) {
        return rejectAction(
          state,
          action,
          `Target grid tier ${targetTier.name} is not higher than current ${currentTier.name}`,
        );
      }

      if (
        targetTier.requiredTechId !== null &&
        !state.research.completedTechIds.includes(targetTier.requiredTechId)
      ) {
        return rejectAction(
          state,
          action,
          `Requires research: ${targetTier.requiredTechId}`,
        );
      }

      if (state.money < targetTier.upgradeCost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${targetTier.upgradeCost})`,
        );
      }

      const upgradedRoomBase: RoomState = {
        ...state.room,
        gridTierId: targetTier.id,
        contractedGridWatts: targetTier.contractedGridWatts,
        maxPowerWatts: Math.max(
          targetTier.contractedGridWatts,
          modifiers.maxPowerWatts,
        ),
        gridFixedCostPerTick: targetTier.gridFixedCostPerTick,
      };
      const usage = computeRoomResourceUsage(
        state.hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        state.racks,
        buildUsageOptions(upgradedRoomBase, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'power',
        `Upgraded electrical grid to ${targetTier.name} (${targetTier.contractedGridWatts}W, -$${targetTier.upgradeCost}, fixed $${targetTier.gridFixedCostPerTick.toFixed(2)}/t)`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money - targetTier.upgradeCost,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          room: applyUsageToRoom(upgradedRoomBase, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
            lastTickGridFixedCost: usage.gridFixedCostPerTick,
            totalCapexSpent:
              state.economy.totalCapexSpent + targetTier.upgradeCost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'RESOLVE_INCIDENT': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }

      const incident = state.activeIncidents.find(
        (inc) => inc.id === action.incidentInstanceId,
      );
      if (!incident) {
        return rejectAction(state, action, 'Active incident not found');
      }
      if (incident.rootCause !== null) {
        return rejectAction(
          state,
          action,
          'Los incidentes de servidor requieren diagnóstico y reparación desde >_ Debug (APPLY_INCIDENT_FIX)',
        );
      }
      if (
        incident.incidentId === 'inc_traffic_spike' &&
        state.traffic.rateLimitRemainingTicks > 0
      ) {
        return rejectAction(state, action, 'Rate limiting is already active');
      }

      const def = INCIDENTS_BY_ID[incident.incidentId];
      const diffProfile =
        DIFFICULTY_PROFILES_BY_ID[state.difficulty] ??
        DIFFICULTY_PROFILES_BY_ID[DEFAULT_DIFFICULTY_ID];
      if (
        def.resolution.moneyCost > 0 &&
        state.money - def.resolution.moneyCost < diffProfile.overdraftLimit
      ) {
        return rejectAction(
          state,
          action,
          `Insufficient credit for ${def.resolution.label} ($${def.resolution.moneyCost})`,
        );
      }

      const rawBurnout = Math.max(
        0,
        def.resolution.burnoutCost +
          (incident.incidentId === 'inc_network_cable_unplugged'
            ? modifiers.networkCableBurnoutDelta
            : 0),
      );

      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        rawBurnout,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse attempting ${def.resolution.label}! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }

      const scaledTicks = Math.max(
        1,
        Math.ceil(def.resolution.durationTicks * burnoutRes.durationMultiplier),
      );
      const task: EngineerTask = {
        kind: 'resolve_incident',
        label: def.resolution.label,
        targetHardwareId: incident.targetHardwareId,
        targetIncidentId: incident.id,
        startedAtTick: state.tick,
        baseDurationTicks: def.resolution.durationTicks,
        totalTicks: scaledTicks,
        remainingTicks: scaledTicks,
        hasRetried: false,
      };

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'engineer',
        `Started ${def.resolution.label} (${scaledTicks}t${def.resolution.moneyCost > 0 ? `, -$${def.resolution.moneyCost}` : ''})`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money - def.resolution.moneyCost,
          economy: {
            ...state.economy,
            totalOpexSpent:
              state.economy.totalOpexSpent + def.resolution.moneyCost,
          },
          engineer: {
            ...burnoutRes.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'RUN_DIAGNOSTIC_CMD': {
      if (state.engineer.lockoutRemainingTicks > 0) {
        return rejectAction(
          state,
          action,
          'Engineer is currently in burnout lockout',
        );
      }

      const incident = state.activeIncidents.find(
        (inc) => inc.id === action.incidentId,
      );
      if (!incident) {
        return rejectAction(state, action, 'Active incident not found');
      }
      if (incident.rootCause === null) {
        return rejectAction(
          state,
          action,
          'Incident does not support server diagnostic commands',
        );
      }

      const target =
        incident.targetHardwareId !== null
          ? state.hardware.find((u) => u.id === incident.targetHardwareId)
          : state.hardware.find((u) => u.category === 'compute');
      if (!target) {
        return rejectAction(state, action, 'Target server not found');
      }

      const nodeIncidents = state.activeIncidents.filter(
        (inc) =>
          inc.rootCause !== null &&
          (inc.targetHardwareId === target.id ||
            (inc.targetHardwareId === null && inc.id === incident.id)),
      );
      const nodeIncidentIds = new Set(nodeIncidents.map((inc) => inc.id));

      const serverPoweredOff =
        nodeIncidents.some((inc) => inc.isPowerOff) ||
        target.status === 'OFFLINE_FAULT' ||
        target.status === 'OFFLINE_BROKEN' ||
        target.status === 'THERMAL_SHUTDOWN' ||
        target.status === 'OFFLINE_MANUAL' ||
        target.status === 'POWER_OUTAGE';

      if (action.cmd !== 'ipmi' && serverPoweredOff) {
        const errMsg = `ssh: ${target.hostname}: host unreachable (powered off). Use out-of-band 'ipmi'.`;
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          target.hostname,
          errMsg,
        );
        return rejectAction(
          {
            ...state,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
          errMsg,
          errMsg,
        );
      }

      const spec = HARDWARE_BY_ID[target.hardwareId];
      let output = '';

      switch (action.cmd) {
        case 'top': {
          const cpuPct = Math.round(target.cpuLoadRatio * 100);
          const ramPct = Math.round(target.ramUsedRatio * 100);
          const ramGb = spec.specs.kind === 'compute' ? spec.specs.ramGb : 0;
          const ramUsedGb = (ramGb * target.ramUsedRatio).toFixed(1);
          const isOom =
            nodeIncidents.some((inc) => inc.rootCause === 'OOM') ||
            target.ramUsedRatio >= COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio;
          output = isOom
            ? `[top] ${target.hostname} CPU: ${cpuPct}% | RAM: ${ramPct}% (${ramUsedGb}/${ramGb} GB) — ALERT: OOM / memory leak thrashing detected`
            : `[top] ${target.hostname} CPU: ${cpuPct}% | RAM: ${ramPct}% (${ramUsedGb}/${ramGb} GB) — Memory nominal`;
          break;
        }
        case 'df': {
          const diskPct = Math.round(target.diskUsedRatio * 100);
          const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 0;
          const diskUsedGb = target.diskUsedGb.toFixed(1);
          const isDiskFull =
            nodeIncidents.some((inc) => inc.rootCause === 'DISK_FULL') ||
            target.diskUsedRatio >=
              COMPUTE_RESOURCE_CONFIG.diskFullThresholdRatio;
          output = isDiskFull
            ? `[df -h] ${target.hostname} /var/log: ${diskPct}% (${diskUsedGb}/${diskGb} GB) — ALERT: /var/log 100% ENOSPC`
            : `[df -h] ${target.hostname} /var/log: ${diskPct}% (${diskUsedGb}/${diskGb} GB) — Filesystem OK`;
          break;
        }
        case 'sensors': {
          const baseCpuTemp =
            state.room.temperatureC + 18 + target.cpuLoadRatio * 20;
          const hasOverheat = nodeIncidents.some(
            (inc) => inc.rootCause === 'OVERHEAT',
          );
          const cpuTempC = hasOverheat
            ? Math.max(88, baseCpuTemp, state.room.temperatureC + 46)
            : baseCpuTemp;
          const isHot =
            hasOverheat ||
            state.room.thermalState === 'throttling' ||
            target.status === 'THERMAL_THROTTLED';
          output = isHot
            ? `[sensors] ${target.hostname} Room: ${state.room.temperatureC.toFixed(1)} °C | CPU: ${cpuTempC.toFixed(1)} °C — ALERT: Thermal throttling active`
            : `[sensors] ${target.hostname} Room: ${state.room.temperatureC.toFixed(1)} °C | CPU: ${cpuTempC.toFixed(1)} °C — Thermal nominal`;
          break;
        }
        case 'ipmi': {
          const hasHardwareFault = nodeIncidents.some(
            (inc) => inc.rootCause === 'HARDWARE_FAULT',
          );
          const hasOverheat = nodeIncidents.some(
            (inc) => inc.rootCause === 'OVERHEAT',
          );
          if (hasHardwareFault) {
            output = `[ipmi sel] ${target.hostname} Power: OFF | BMC Event: HARDWARE_POST_ERROR (Component/PSU fault${hasOverheat ? ' + THERMAL_THROTTLE_WARNING' : ''})`;
          } else if (hasOverheat) {
            output = serverPoweredOff
              ? `[ipmi sel] ${target.hostname} Power: OFF | BMC Event: THERMAL_SHUTDOWN (Room ${state.room.temperatureC.toFixed(1)} °C)`
              : `[ipmi sel] ${target.hostname} Power: ON | BMC Event: THERMAL_THROTTLE_WARNING (Room ${state.room.temperatureC.toFixed(1)} °C)`;
          } else {
            output = `[ipmi sel] ${target.hostname} Power: ON | BMC Event: NO_HARDWARE_FAULT (OS/storage/memory fault — check SSH)`;
          }
          break;
        }
      }

      const activeIncidents = state.activeIncidents.map((inc) => {
        if (!nodeIncidentIds.has(inc.id)) return inc;
        const nextClues = inc.discoveredClues.includes(action.cmd)
          ? inc.discoveredClues
          : [...inc.discoveredClues, action.cmd];
        return { ...inc, discoveredClues: nextClues };
      });

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        output,
      );

      return acceptAction(
        {
          ...state,
          activeIncidents,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
        output,
      );
    }

    case 'APPLY_INCIDENT_FIX': {
      if (state.engineer.lockoutRemainingTicks > 0) {
        return rejectAction(
          state,
          action,
          'Engineer is currently in burnout lockout',
        );
      }

      const anchorIncident = state.activeIncidents.find(
        (inc) => inc.id === action.incidentId,
      );
      if (!anchorIncident) {
        return rejectAction(state, action, 'Active incident not found');
      }
      if (anchorIncident.rootCause === null) {
        return rejectAction(
          state,
          action,
          'Incident requires standard resolution instead of server fix',
        );
      }

      const targetUnit =
        anchorIncident.targetHardwareId !== null
          ? state.hardware.find((u) => u.id === anchorIncident.targetHardwareId)
          : state.hardware.find((u) => u.category === 'compute');
      const targetLabel = targetUnit?.hostname ?? 'cpd';

      const nodeIncidents = state.activeIncidents.filter(
        (inc) =>
          inc.rootCause !== null &&
          (anchorIncident.targetHardwareId !== null
            ? inc.targetHardwareId === anchorIncident.targetHardwareId
            : inc.id === anchorIncident.id),
      );
      const matchedIncident =
        nodeIncidents.find(
          (inc) =>
            inc.rootCause !== null &&
            INCIDENT_FIX_BY_ROOT_CAUSE[inc.rootCause] === action.fixType,
        ) ?? null;

      if (matchedIncident === null) {
        const nextBurnout = Math.min(
          BURNOUT_CONFIG.maxBurnout,
          state.engineer.burnout + INCIDENT_CONFIG.wrongFixBurnoutPenalty,
        );
        const collapsed = nextBurnout >= BURNOUT_CONFIG.maxBurnout;
        const nextEngineer: EngineerState = collapsed
          ? {
              ...state.engineer,
              burnout: BURNOUT_CONFIG.maxBurnout,
              stateId: 'lockout',
              lastManualActionTick: state.tick,
              lockoutRemainingTicks: BURNOUT_CONFIG.lockoutDurationTicks,
              activeTask: null,
            }
          : {
              ...state.engineer,
              burnout: nextBurnout,
              stateId: getBurnoutBand(nextBurnout, 0).id,
              lastManualActionTick: state.tick,
            };

        const errMsg = `Fix incorrecto (${action.fixType}) en ${targetLabel}: la causa raíz no coincide (+${INCIDENT_CONFIG.wrongFixBurnoutPenalty}% estrés).`;
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          targetLabel,
          errMsg,
        );
        const fbRes = appendFeedback(
          state.recentFeedback,
          state.nextFeedbackId,
          state.tick,
          targetUnit ? 'hardware' : 'room',
          targetUnit?.id ?? null,
          `Fix erróneo · +${INCIDENT_CONFIG.wrongFixBurnoutPenalty}% Estrés`,
          'warning',
        );

        return rejectAction(
          {
            ...state,
            engineer: nextEngineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
            recentFeedback: fbRes.recentFeedback,
            nextFeedbackId: fbRes.nextFeedbackId,
          },
          action,
          errMsg,
          errMsg,
        );
      }

      const moneyCost =
        action.fixType === 'REPLACE_PART'
          ? INCIDENT_CONFIG.replacePartMoneyCost
          : 0;
      const availableEmergencyCash = state.money - ECONOMY_CONFIG.overdraftLimit;
      if (moneyCost > 0 && availableEmergencyCash < moneyCost) {
        const errMsg = `Fondos insuficientes para ${action.fixType} ($${state.money.toFixed(0)} con descubierto hasta $${ECONOMY_CONFIG.overdraftLimit} < $${moneyCost})`;
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          targetLabel,
          errMsg,
        );
        return rejectAction(
          {
            ...state,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
          errMsg,
          errMsg,
        );
      }

      const def = INCIDENTS_BY_ID[matchedIncident.incidentId];
      const nextActiveIncidents = state.activeIncidents.filter(
        (inc) => inc.id !== matchedIncident.id,
      );
      const remainingNodeIncidents = nextActiveIncidents.filter(
        (inc) =>
          inc.rootCause !== null &&
          (matchedIncident.targetHardwareId !== null
            ? inc.targetHardwareId === matchedIncident.targetHardwareId
            : false),
      );
      const remainingCount = remainingNodeIncidents.length;

      const nextIncidentCooldowns: Record<IncidentId, number> = {
        ...state.incidentCooldowns,
        [matchedIncident.incidentId]: def.trigger.cooldownTicks,
      };
      const nextGlobalCooldown = Math.max(
        state.globalIncidentCooldownTicks,
        INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
      );

      let nextRoom = state.room;
      if (action.fixType === 'COOL_SERVER') {
        const tempDrop =
          def.resolution.tempDropC ?? THERMAL_CONFIG.emergencyVentTempDropC;
        const ventDuration =
          def.resolution.effectDurationTicks ??
          THERMAL_CONFIG.emergencyVentDurationTicks;
        const throttlingMinTemp =
          THERMAL_CONFIG.bands.find((b) => b.id === 'throttling')?.minTempC ??
          36.0;
        const cooledTemp = Math.max(
          THERMAL_CONFIG.ambientTempC,
          Math.min(
            state.room.temperatureC - tempDrop,
            throttlingMinTemp - 1.0,
          ),
        );
        const clearedShutdown =
          state.room.thermalShutdownActive &&
          cooledTemp < THERMAL_CONFIG.shutdownRecoveryTempC
            ? false
            : state.room.thermalShutdownActive;
        const nextThermalBand = getThermalBand(cooledTemp, clearedShutdown);
        nextRoom = {
          ...state.room,
          temperatureC: cooledTemp,
          thermalShutdownActive: clearedShutdown,
          thermalState: nextThermalBand.id,
          emergencyVentRemainingTicks: ventDuration,
        };
      }

      const nextThermalBand = getThermalBand(
        nextRoom.temperatureC,
        nextRoom.thermalShutdownActive,
      );
      const nextIsThrottling =
        !nextRoom.thermalShutdownActive && nextThermalBand.id === 'throttling';

      const nextHardware = state.hardware.map((u) => {
        if (u.id !== matchedIncident.targetHardwareId) return u;
        let patched: HardwareInstance = {
          ...u,
          status: 'ONLINE',
        };
        if (action.fixType === 'PURGE_LOGS') {
          const spec = HARDWARE_BY_ID[u.hardwareId];
          const baseRatio =
            spec.specs.kind === 'compute' ? spec.specs.baseDiskUsedRatio : 0;
          const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 0;
          patched = {
            ...patched,
            diskUsedGb: diskGb * baseRatio,
            diskUsedRatio: baseRatio,
            diskWarningLogged: false,
          };
        } else if (action.fixType === 'RESTART_OOM') {
          patched = {
            ...patched,
            uptimeTicks: 0,
            memoryLeakRatio: 0,
            ramUsedRatio: COMPUTE_RESOURCE_CONFIG.baseRamRatio,
            rebootRemainingTicks: 0,
            ramWarningLogged: false,
          };
        }
        return {
          ...patched,
          status: deriveHardwareStatus(
            patched,
            nextActiveIncidents,
            nextRoom.thermalShutdownActive,
            nextIsThrottling,
            nextRoom.isBreakerTripped,
          ),
        };
      });

      const nextBurnout = Math.max(
        BURNOUT_CONFIG.minBurnout,
        state.engineer.burnout - INCIDENT_CONFIG.correctFixBurnoutRelief,
      );
      const nextEngineer: EngineerState = {
        ...state.engineer,
        burnout: nextBurnout,
        stateId: getBurnoutBand(nextBurnout, state.engineer.lockoutRemainingTicks)
          .id,
      };

      const usage = computeRoomResourceUsage(
        nextHardware,
        state.pendingDeliveries,
        modifiers,
        nextActiveIncidents,
        state.racks,
        buildUsageOptions(nextRoom, state.activeWorldEvent),
      );

      const updatedTargetUnit = targetUnit
        ? nextHardware.find((u) => u.id === targetUnit.id)
        : undefined;
      const remainingStatusLabel =
        updatedTargetUnit?.status === 'OFFLINE_FAULT'
          ? 'OFFLINE_FAULT'
          : 'DEGRADADO';

      const okMsg =
        remainingCount > 0
          ? `⚠️ Problema de ${matchedIncident.rootCause} solventado, pero ${targetLabel} sigue ${remainingStatusLabel}: quedan ${remainingCount === 1 ? 'otra incidencia activa' : `${remainingCount} incidencias activas`}. Revisa otros subsistemas.`
          : `Fix aplicado (${action.fixType}): ${targetLabel} restaurado a ONLINE (-${INCIDENT_CONFIG.correctFixBurnoutRelief}% estrés${moneyCost > 0 ? `, -$${moneyCost}` : ''}).`;

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        remainingCount > 0 ? 'WARN' : 'INFO',
        targetLabel,
        okMsg,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        targetUnit ? 'hardware' : 'room',
        targetUnit?.id ?? null,
        remainingCount > 0 ? 'Fix parcial · quedan fallos' : 'Incidente resuelto',
        remainingCount > 0 ? 'warning' : 'success',
      );

      const pmTrigger: PostmortemTriggerKind | null =
        matchedIncident.incidentId === 'inc_psu_burnout' ||
        matchedIncident.incidentId === 'inc_memory_leak_hang' ||
        matchedIncident.incidentId === 'inc_disk_full_logs' ||
        matchedIncident.incidentId === 'inc_traffic_spike'
          ? matchedIncident.incidentId
          : null;
      const nextPostmortems = pmTrigger
        ? maybeQueuePostmortem({
            postmortems: state.postmortems,
            tick: state.tick,
            triggerKind: pmTrigger,
            sourceLabel: targetUnit?.hostname ?? 'CPD',
          })
        : state.postmortems;

      return acceptAction(
        {
          ...state,
          money: state.money - moneyCost,
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          hardware: nextHardware,
          activeIncidents: nextActiveIncidents,
          incidentCooldowns: nextIncidentCooldowns,
          globalIncidentCooldownTicks: nextGlobalCooldown,
          room: applyUsageToRoom(nextRoom, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            energyCostPerTick: usage.energyCostPerTick,
            totalOpexSpent: state.economy.totalOpexSpent + moneyCost,
          },
          engineer: nextEngineer,
          postmortems: nextPostmortems,
          onboarding: markOnboardingStepCompleted(
            state.onboarding,
            'step_ssh_debug',
          ),
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
        okMsg,
      );
    }

    case 'CLEAN_LOGS': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }

      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target || target.category !== 'compute') {
        return rejectAction(state, action, 'Compute server not found');
      }
      if (
        state.activeIncidents.some(
          (inc) => inc.rootCause !== null && inc.targetHardwareId === target.id,
        )
      ) {
        return rejectAction(
          state,
          action,
          'Incidente de servidor activo: usa >_ Debug para diagnosticar y reparar',
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING' ||
        target.status === 'OFFLINE_BROKEN' ||
        target.status === 'OFFLINE_FAULT' ||
        target.status === 'OFFLINE_MANUAL' ||
        target.status === 'REBOOTING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot clean logs while ${target.hostname} is ${target.status}`,
        );
      }

      const resDef = INCIDENTS_BY_ID.inc_disk_full_logs.resolution;
      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        resDef.burnoutCost,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse while purging logs! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }

      const scaledTicks = Math.max(
        1,
        Math.ceil(resDef.durationTicks * burnoutRes.durationMultiplier),
      );
      const task: EngineerTask = {
        kind: 'clean_logs',
        label: `Purge logs on ${target.hostname}`,
        targetHardwareId: target.id,
        targetIncidentId: null,
        startedAtTick: state.tick,
        baseDurationTicks: resDef.durationTicks,
        totalTicks: scaledTicks,
        remainingTicks: scaledTicks,
        hasRetried: false,
      };

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        `Purging /var/log (${scaledTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          engineer: {
            ...burnoutRes.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'REBOOT_SERVER': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }

      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target || target.category !== 'compute') {
        return rejectAction(state, action, 'Compute server not found');
      }
      if (
        state.activeIncidents.some(
          (inc) => inc.rootCause !== null && inc.targetHardwareId === target.id,
        )
      ) {
        return rejectAction(
          state,
          action,
          'Incidente de servidor activo: usa >_ Debug para diagnosticar y reparar',
        );
      }
      if (
        target.status === 'AWAITING_INSTALL' ||
        target.status === 'INSTALLING' ||
        target.status === 'OFFLINE_BROKEN' ||
        target.status === 'OFFLINE_FAULT' ||
        target.status === 'OFFLINE_MANUAL' ||
        target.status === 'REBOOTING'
      ) {
        return rejectAction(
          state,
          action,
          `Cannot reboot ${target.hostname} when ${target.status}`,
        );
      }

      const resDef = INCIDENTS_BY_ID.inc_memory_leak_hang.resolution;
      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        resDef.burnoutCost,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse during reboot! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }

      const scaledTicks = Math.max(
        1,
        Math.ceil(resDef.durationTicks * burnoutRes.durationMultiplier),
      );
      const task: EngineerTask = {
        kind: 'reboot_server',
        label: `Hard reboot ${target.hostname}`,
        targetHardwareId: target.id,
        targetIncidentId: null,
        startedAtTick: state.tick,
        baseDurationTicks: resDef.durationTicks,
        totalTicks: scaledTicks,
        remainingTicks: scaledTicks,
        hasRetried: false,
      };

      const hardware = state.hardware.map((u) =>
        u.id === target.id
          ? {
              ...u,
              status: 'REBOOTING' as const,
              effectiveRps: 0,
              servedRps: 0,
              cpuLoadRatio: 0,
            }
          : u,
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        `Initiated hard reboot (${scaledTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          hardware,
          engineer: {
            ...burnoutRes.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'ENABLE_RATE_LIMIT': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }
      if (state.traffic.rateLimitRemainingTicks > 0) {
        return rejectAction(state, action, 'Rate limiting is already active');
      }

      const resDef = INCIDENTS_BY_ID.inc_traffic_spike.resolution;
      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        resDef.burnoutCost,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse enabling rate limit! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }

      const scaledTicks = Math.max(
        1,
        Math.ceil(resDef.durationTicks * burnoutRes.durationMultiplier),
      );
      const task: EngineerTask = {
        kind: 'enable_rate_limit',
        label: resDef.label,
        targetHardwareId: null,
        targetIncidentId: null,
        startedAtTick: state.tick,
        baseDurationTicks: resDef.durationTicks,
        totalTicks: scaledTicks,
        remainingTicks: scaledTicks,
        hasRetried: false,
      };

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'traffic',
        `Configuring rate limiting (${scaledTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          engineer: {
            ...burnoutRes.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'TAKE_MICRO_BREAK': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }
      if (state.engineer.microBreakCooldownRemaining > 0) {
        return rejectAction(
          state,
          action,
          `Micro-break on cooldown (${state.engineer.microBreakCooldownRemaining}t remaining)`,
        );
      }

      const task: EngineerTask = {
        kind: 'micro_break',
        label: 'Coffee / Micro-Break',
        targetHardwareId: null,
        targetIncidentId: null,
        startedAtTick: state.tick,
        baseDurationTicks: BURNOUT_CONFIG.microBreakDurationTicks,
        totalTicks: BURNOUT_CONFIG.microBreakDurationTicks,
        remainingTicks: BURNOUT_CONFIG.microBreakDurationTicks,
        hasRetried: false,
      };

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'engineer',
        `Taking a coffee micro-break (${BURNOUT_CONFIG.microBreakDurationTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          engineer: {
            ...state.engineer,
            activeTask: task,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'START_RESEARCH': {
      const node = TECH_BY_ID[action.techId];
      if (!node) {
        return rejectAction(state, action, `Unknown tech id: ${action.techId}`);
      }
      if (state.research.completedTechIds.includes(node.id)) {
        return rejectAction(state, action, `Tech ${node.id} already completed`);
      }
      if (state.research.activeResearch !== null) {
        return rejectAction(
          state,
          action,
          `Research slot occupied by ${state.research.activeResearch.techId}`,
        );
      }
      const missingPrereqs = node.prerequisites.filter(
        (prereq) => !state.research.completedTechIds.includes(prereq),
      );
      if (missingPrereqs.length > 0) {
        return rejectAction(
          state,
          action,
          `Missing prerequisites: ${missingPrereqs.join(', ')}`,
        );
      }

      // Capstone Era 2 research requires meeting all quantified Era 2 milestones
      if (node.id === ERA2_UNLOCK_REQUIREMENT.requiredTechId) {
        if (!state.era2Progress.sustainedRpsMet) {
          return rejectAction(
            state,
            action,
            `Requires >= ${ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold} req/s sustained for ${ERA2_UNLOCK_REQUIREMENT.sustainedTicks} ticks`,
          );
        }
        if (!state.era2Progress.slaMet) {
          return rejectAction(
            state,
            action,
            `Requires rolling SLA >= ${(ERA2_UNLOCK_REQUIREMENT.minRollingSla * 100).toFixed(1)}%`,
          );
        }
        if (!state.era2Progress.reputationMet) {
          return rejectAction(
            state,
            action,
            `Requires reputation >= ${ERA2_UNLOCK_REQUIREMENT.minReputation}`,
          );
        }
        if (state.money < ERA2_UNLOCK_REQUIREMENT.minBudget) {
          return rejectAction(
            state,
            action,
            `Requires migration capital >= $${ERA2_UNLOCK_REQUIREMENT.minBudget}`,
          );
        }
      }

      // Capstone Era 3 research requires being in Era 2 and meeting Era 3 milestones
      if (node.id === ERA3_UNLOCK_REQUIREMENT.requiredTechId) {
        if (state.currentEra < 2) {
          return rejectAction(
            state,
            action,
            'Avanza a Era 2 (ADVANCE_ERA) antes de investigar el Capstone de Era 3',
          );
        }
        if (!state.eraProgress.sustainedRpsMet) {
          return rejectAction(
            state,
            action,
            `Requires >= ${ERA3_UNLOCK_REQUIREMENT.sustainedRpsThreshold} req/s sustained for ${ERA3_UNLOCK_REQUIREMENT.sustainedTicks} ticks`,
          );
        }
        if (!state.eraProgress.slaMet) {
          return rejectAction(
            state,
            action,
            `Requires rolling SLA >= ${(ERA3_UNLOCK_REQUIREMENT.minRollingSla * 100).toFixed(1)}%`,
          );
        }
        if (!state.eraProgress.reputationMet) {
          return rejectAction(
            state,
            action,
            `Requires reputation >= ${ERA3_UNLOCK_REQUIREMENT.minReputation}`,
          );
        }
        if (state.money < ERA3_UNLOCK_REQUIREMENT.minBudget) {
          return rejectAction(
            state,
            action,
            `Requires migration capital >= $${ERA3_UNLOCK_REQUIREMENT.minBudget}`,
          );
        }
      }

      // Capstone Era 4 research requires being in Era 3 and meeting Era 4 milestones
      if (node.id === ERA4_UNLOCK_REQUIREMENT.requiredTechId) {
        if (state.currentEra < 3) {
          return rejectAction(
            state,
            action,
            'Avanza a Era 3 (ADVANCE_ERA) antes de investigar el Capstone de Era 4',
          );
        }
        if (!state.eraProgress.sustainedRpsMet) {
          return rejectAction(
            state,
            action,
            `Requires >= ${ERA4_UNLOCK_REQUIREMENT.sustainedRpsThreshold} req/s sustained for ${ERA4_UNLOCK_REQUIREMENT.sustainedTicks} ticks`,
          );
        }
        if (!state.eraProgress.slaMet) {
          return rejectAction(
            state,
            action,
            `Requires rolling SLA >= ${(ERA4_UNLOCK_REQUIREMENT.minRollingSla * 100).toFixed(1)}%`,
          );
        }
        if (!state.eraProgress.reputationMet) {
          return rejectAction(
            state,
            action,
            `Requires reputation >= ${ERA4_UNLOCK_REQUIREMENT.minReputation}`,
          );
        }
        if (state.money < ERA4_UNLOCK_REQUIREMENT.minBudget) {
          return rejectAction(
            state,
            action,
            `Requires migration capital >= $${ERA4_UNLOCK_REQUIREMENT.minBudget}`,
          );
        }
      }

      if (state.money < node.moneyCost) {
        return rejectAction(
          state,
          action,
          `Insufficient funds ($${state.money.toFixed(0)} < $${node.moneyCost})`,
        );
      }

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'research',
        `Started research: ${node.name} (-$${node.moneyCost}, ${node.researchTicks}t)`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money - node.moneyCost,
          economy: {
            ...state.economy,
            totalCapexSpent: state.economy.totalCapexSpent + node.moneyCost,
          },
          research: {
            ...state.research,
            activeResearch: {
              techId: node.id,
              startedAtTick: state.tick,
              totalTicks: node.researchTicks,
              remainingTicks: node.researchTicks,
            },
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'MAINTAIN_HARDWARE': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }

      const target = state.hardware.find((u) => u.id === action.instanceId);
      if (!target) {
        return rejectAction(state, action, 'Hardware instance not found');
      }

      if (
        state.activeIncidents.some(
          (inc) => inc.rootCause !== null && inc.targetHardwareId === target.id,
        )
      ) {
        return rejectAction(
          state,
          action,
          'Incidente de servidor activo: usa >_ Debug para diagnosticar y reparar',
        );
      }

      if (!isHardwareOperational(target.status)) {
        return rejectAction(
          state,
          action,
          `No se puede mantener ${target.hostname} en estado ${target.status}`,
        );
      }

      if (target.maintenanceCooldownRemaining > 0) {
        return rejectAction(
          state,
          action,
          `Mantenimiento en cooldown (${target.maintenanceCooldownRemaining}t)`,
        );
      }

      const burnoutCost =
        target.category === 'compute'
          ? MAINTENANCE_CONFIG.computeBurnoutCost
          : target.category === 'cooling'
            ? MAINTENANCE_CONFIG.coolingBurnoutCost
            : target.category === 'network'
              ? MAINTENANCE_CONFIG.networkBurnoutCost
              : MAINTENANCE_CONFIG.powerBurnoutCost;

      const burnoutRes = applyManualBurnoutCost(
        state.engineer,
        state.tick,
        burnoutCost,
      );
      if (burnoutRes.collapsed) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'ERR',
          'engineer',
          `Burnout collapse during maintenance on ${target.hostname}! Locked out for ${BURNOUT_CONFIG.lockoutDurationTicks} ticks`,
        );
        const fbRes = appendFeedback(
          state.recentFeedback,
          state.nextFeedbackId,
          state.tick,
          'hardware',
          target.id,
          'Burnout! Bloqueado',
          'warning',
        );
        return acceptAction(
          {
            ...state,
            engineer: burnoutRes.engineer,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
            recentFeedback: fbRes.recentFeedback,
            nextFeedbackId: fbRes.nextFeedbackId,
          },
          action,
        );
      }

      let hardware = state.hardware;
      let room = state.room;
      let energyCostPerTick = state.energyCostPerTick;
      let logMessage = '';
      let feedbackText = '';
      let feedbackTone: 'success' | 'info' | 'cooling' = 'success';

      if (target.category === 'compute') {
        const spec = HARDWARE_BY_ID[target.hardwareId];
        const baseRatio =
          spec.specs.kind === 'compute' ? spec.specs.baseDiskUsedRatio : 0;
        const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 0;
        const baseDiskGb = diskGb * baseRatio;
        const freedGb = Math.max(0, target.diskUsedGb - baseDiskGb);
        const pctBonus = Math.round(
          MAINTENANCE_CONFIG.computeEfficiencyBonusRatio * 100,
        );

        hardware = state.hardware.map((u) =>
          u.id === target.id
            ? {
                ...u,
                diskUsedGb: baseDiskGb,
                diskUsedRatio: baseRatio,
                diskWarningLogged: false,
                maintenanceCooldownRemaining:
                  MAINTENANCE_CONFIG.computeCooldownTicks,
                maintenanceBoostRemainingTicks:
                  MAINTENANCE_CONFIG.computeBoostDurationTicks,
              }
            : u,
        );
        logMessage = `Mantenimiento básico: logs limpiados (-${freedGb.toFixed(1)} GB) y +${pctBonus}% RPS (${MAINTENANCE_CONFIG.computeBoostDurationTicks}t)`;
        feedbackText =
          freedGb >= 1
            ? `Logs OK · +${pctBonus}% RPS`
            : `Optimizado · +${pctBonus}% RPS`;
        feedbackTone = 'success';
      } else if (target.category === 'cooling') {
        const cooledTemp = Math.max(
          THERMAL_CONFIG.ambientTempC,
          state.room.temperatureC - MAINTENANCE_CONFIG.coolingTempDropC,
        );
        const actualDrop = Math.max(0, state.room.temperatureC - cooledTemp);
        const clearedShutdown =
          state.room.thermalShutdownActive &&
          cooledTemp < THERMAL_CONFIG.shutdownRecoveryTempC
            ? false
            : state.room.thermalShutdownActive;
        const nextThermalBand = getThermalBand(cooledTemp, clearedShutdown);
        const pctCooling = Math.round(
          MAINTENANCE_CONFIG.coolingBonusRatio * 100,
        );

        const cooledRoomBase: RoomState = {
          ...state.room,
          temperatureC: cooledTemp,
          thermalShutdownActive: clearedShutdown,
          thermalState: nextThermalBand.id,
        };
        hardware = state.hardware.map((u) =>
          u.id === target.id
            ? {
                ...u,
                filterHealth: 100,
                maintenanceCooldownRemaining:
                  MAINTENANCE_CONFIG.coolingCooldownTicks,
                maintenanceBoostRemainingTicks:
                  MAINTENANCE_CONFIG.coolingBoostDurationTicks,
              }
            : u,
        );
        const usage = computeRoomResourceUsage(
          hardware,
          state.pendingDeliveries,
          modifiers,
          state.activeIncidents,
          state.racks,
          buildUsageOptions(cooledRoomBase, state.activeWorldEvent),
        );
        room = applyUsageToRoom(cooledRoomBase, usage, state.activeWorldEvent);
        energyCostPerTick = usage.energyCostPerTick;
        logMessage = `Limpieza de filtros A/C (-${actualDrop.toFixed(1)}°C, +${pctCooling}% frío por ${MAINTENANCE_CONFIG.coolingBoostDurationTicks}t)`;
        feedbackText =
          actualDrop >= 0.1
            ? `-${actualDrop.toFixed(1)}°C · Filtros OK`
            : `Filtros OK · +${pctCooling}% Frío`;
        feedbackTone = 'cooling';
      } else if (target.category === 'network') {
        const pctNet = Math.round(
          MAINTENANCE_CONFIG.networkCapacityBonusRatio * 100,
        );
        const netSpec = HARDWARE_BY_ID[target.hardwareId].specs;
        const isPerimeter =
          netSpec.kind === 'network' && netSpec.networkRole === 'perimeter';
        hardware = state.hardware.map((u) =>
          u.id === target.id
            ? {
                ...u,
                maintenanceCooldownRemaining:
                  MAINTENANCE_CONFIG.networkCooldownTicks,
                maintenanceBoostRemainingTicks:
                  MAINTENANCE_CONFIG.networkBoostDurationTicks,
              }
            : u,
        );
        logMessage = isPerimeter
          ? `Firewall Perimetral: caché purgada y filtros actualizados (+${pctNet}% red por ${MAINTENANCE_CONFIG.networkBoostDurationTicks}t)`
          : `Switch ToR: tablas ARP/CAM purgadas y enlaces optimizados (+${pctNet}% red por ${MAINTENANCE_CONFIG.networkBoostDurationTicks}t)`;
        feedbackText = isPerimeter
          ? `Caché OK · +${pctNet}% FW`
          : `Caché OK · +${pctNet}% ToR`;
        feedbackTone = 'info';
      } else {
        const pctPower = Math.round(
          MAINTENANCE_CONFIG.powerDrawReductionRatio * 100,
        );
        hardware = state.hardware.map((u) =>
          u.id === target.id
            ? {
                ...u,
                maintenanceCooldownRemaining:
                  MAINTENANCE_CONFIG.powerCooldownTicks,
                maintenanceBoostRemainingTicks:
                  MAINTENANCE_CONFIG.powerBoostDurationTicks,
              }
            : u,
        );
        const usage = computeRoomResourceUsage(
          hardware,
          state.pendingDeliveries,
          modifiers,
          state.activeIncidents,
          state.racks,
          buildUsageOptions(state.room, state.activeWorldEvent),
        );
        room = applyUsageToRoom(state.room, usage, state.activeWorldEvent);
        energyCostPerTick = usage.energyCostPerTick;
        logMessage = `Test de baterías UPS (-${pctPower}% consumo por ${MAINTENANCE_CONFIG.powerBoostDurationTicks}t)`;
        feedbackText = `UPS OK · -${pctPower}% W`;
        feedbackTone = 'info';
      }

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        target.hostname,
        logMessage,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'hardware',
        target.id,
        feedbackText,
        feedbackTone,
      );

      return acceptAction(
        {
          ...state,
          totalPowerWatts: room.currentPowerWatts,
          maxPowerWatts: room.contractedGridWatts,
          energyCostPerTick,
          hardware,
          room,
          economy: {
            ...state.economy,
            energyCostPerTick,
          },
          engineer: burnoutRes.engineer,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'DESK_QUICK_REST': {
      const busyReason = isEngineerAvailable(state.engineer);
      if (busyReason !== null) {
        return rejectAction(state, action, busyReason);
      }
      if (state.engineer.deskRestCooldownRemaining > 0) {
        return rejectAction(
          state,
          action,
          `Descanso en cooldown (${state.engineer.deskRestCooldownRemaining}t)`,
        );
      }

      const nextBurnout = Math.max(
        BURNOUT_CONFIG.minBurnout,
        state.engineer.burnout - MAINTENANCE_CONFIG.deskRestBurnoutReduction,
      );
      const actualDrop = Math.max(0, state.engineer.burnout - nextBurnout);
      const nextBand = getBurnoutBand(nextBurnout, 0);

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'desk',
        actualDrop >= 1
          ? `Descanso rápido con café (-${Math.round(actualDrop)}% estrés, ahora ${Math.round(nextBurnout)}%)`
          : 'Café rápido en el escritorio (estrés al 0%)',
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'desk',
        null,
        actualDrop >= 1 ? `-${Math.round(actualDrop)}% Estrés` : 'Café OK · 0%',
        'success',
      );

      return acceptAction(
        {
          ...state,
          engineer: {
            ...state.engineer,
            burnout: nextBurnout,
            stateId: nextBand.id,
            deskRestCooldownRemaining: MAINTENANCE_CONFIG.deskRestCooldownTicks,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'SMART_MAINTAIN': {
      if (action.target.kind === 'desk') {
        return applyAction(state, { type: 'DESK_QUICK_REST' });
      }

      const targetId = action.target.instanceId;
      const target = state.hardware.find((u) => u.id === targetId);
      if (!target) {
        return rejectAction(state, action, 'Hardware instance not found');
      }

      // Priority 1: Active incident directly affecting this hardware unit
      const directIncident = state.activeIncidents.find(
        (inc) => inc.targetHardwareId === target.id,
      );
      if (directIncident) {
        if (directIncident.rootCause !== null) {
          return rejectAction(
            state,
            action,
            'Incidente de servidor activo: usa >_ Debug para diagnosticar y reparar',
          );
        }
        return applyAction(state, {
          type: 'RESOLVE_INCIDENT',
          incidentInstanceId: directIncident.id,
        });
      }

      // Priority 1b: Global traffic spike mitigation on network equipment
      if (
        target.category === 'network' &&
        state.traffic.rateLimitRemainingTicks === 0
      ) {
        const spikeIncident = state.activeIncidents.find(
          (inc) => inc.incidentId === 'inc_traffic_spike',
        );
        if (spikeIncident) {
          return applyAction(state, {
            type: 'RESOLVE_INCIDENT',
            incidentInstanceId: spikeIncident.id,
          });
        }
      }

      // Priority 1.5: Delivered equipment awaiting physical mounting
      if (target.status === 'AWAITING_INSTALL') {
        return applyAction(state, {
          type: 'INSTALL_HARDWARE',
          instanceId: target.id,
        });
      }

      // Priority 2: Category-specific basic tactical maintenance
      return applyAction(state, {
        type: 'MAINTAIN_HARDWARE',
        instanceId: target.id,
      });
    }

    case 'ACCEPT_CONTRACT': {
      const offer = state.contracts.availableOffers.find(
        (o) => o.offerId === action.offerId,
      );
      if (!offer) {
        return rejectAction(
          state,
          action,
          `Contract offer not found: ${action.offerId}`,
        );
      }

      const activeNonStarterCount = state.contracts.activeContracts.filter(
        (c) => !c.isStarterBaseline,
      ).length;
      if (activeNonStarterCount >= roomTierConfig.maxActiveContracts) {
        return rejectAction(
          state,
          action,
          `Límite de contratos activos alcanzado (máx. ${roomTierConfig.maxActiveContracts} en ${roomTierConfig.name})`,
        );
      }

      const template = CONTRACTS_BY_ID[offer.templateId];
      if (!template) {
        return rejectAction(
          state,
          action,
          `Unknown contract template: ${offer.templateId}`,
        );
      }

      let rngState = state.rngState;
      const rng: Rng = () => {
        const step = nextPrngStep(rngState);
        rngState = step.nextState;
        return step.value;
      };

      const baseContract = createActiveContractFromTemplate(
        template,
        `ctr_${state.nextEntitySeq}`,
        state.tick,
      );
      const newContract = {
        ...baseContract,
        payoutPerTick: offer.payoutPerTick,
        completionBonus: offer.completionBonus,
        clientTrustLevel: offer.clientTrustLevel ?? state.contracts.clientTrust[offer.templateId] ?? 0,
      };
      const nextActiveContracts = [
        ...state.contracts.activeContracts,
        newContract,
      ];
      const remainingOffers = state.contracts.availableOffers.filter(
        (o) => o.offerId !== offer.offerId,
      );
      const rolled = rollContractOffers({
        tick: state.tick,
        currentEra: state.currentEra,
        reputation: state.sla.reputation,
        activeContracts: nextActiveContracts,
        existingOffers: remainingOffers,
        clientTrust: state.contracts.clientTrust,
        nextEntitySeq: state.nextEntitySeq + 1,
        rng,
      });

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'contracts',
        `Contrato firmado: ${newContract.clientName} (+${newContract.demandRps} RPS · SLA ${(newContract.targetSla * 100).toFixed(1)}% · $${newContract.payoutPerTick.toFixed(2)}/t · ${newContract.totalTicks}t)`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        `Contrato: ${newContract.clientName}`,
        'success',
      );

      return acceptAction(
        {
          ...state,
          rngState,
          nextEntitySeq: rolled.nextEntitySeq,
          contracts: {
            ...state.contracts,
            availableOffers: rolled.offers,
            activeContracts: nextActiveContracts,
          },
          onboarding: markOnboardingStepCompleted(
            state.onboarding,
            'step_news_contract',
          ),
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'DECLINE_CONTRACT': {
      const offer = state.contracts.availableOffers.find(
        (o) => o.offerId === action.offerId,
      );
      if (!offer) {
        return rejectAction(
          state,
          action,
          `Contract offer not found: ${action.offerId}`,
        );
      }

      let rngState = state.rngState;
      const rng: Rng = () => {
        const step = nextPrngStep(rngState);
        rngState = step.nextState;
        return step.value;
      };

      const remainingOffers = state.contracts.availableOffers.filter(
        (o) => o.offerId !== offer.offerId,
      );
      const rolled = rollContractOffers({
        tick: state.tick,
        currentEra: state.currentEra,
        reputation: state.sla.reputation,
        activeContracts: state.contracts.activeContracts,
        existingOffers: remainingOffers,
        nextEntitySeq: state.nextEntitySeq,
        rng,
      });

      return acceptAction(
        {
          ...state,
          rngState,
          nextEntitySeq: rolled.nextEntitySeq,
          contracts: {
            ...state.contracts,
            availableOffers: rolled.offers,
          },
        },
        action,
      );
    }

    case 'TERMINATE_CONTRACT': {
      const target = state.contracts.activeContracts.find(
        (c) => c.id === action.contractId,
      );
      if (!target) {
        return rejectAction(
          state,
          action,
          `Active contract not found: ${action.contractId}`,
        );
      }
      if (target.isStarterBaseline) {
        return rejectAction(
          state,
          action,
          'No se puede rescindir el contrato base de Pymes locales',
        );
      }

      const fee = Math.round(
        target.breachPenalty * CONTRACTS_CONFIG.terminationPenaltyRatio,
      );
      const repDelta = Math.round(target.reputationFailure * 0.5);
      const nextReputation = Math.max(
        SLA_CONFIG.minReputation,
        Math.min(SLA_CONFIG.maxReputation, state.sla.reputation + repDelta),
      );
      const nextActiveContracts = state.contracts.activeContracts.filter(
        (c) => c.id !== target.id,
      );

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'WARN',
        'contracts',
        `Contrato rescindido anticipadamente: ${target.clientName} (cláusula -$${fee}, rep ${repDelta})`,
      );

      return acceptAction(
        {
          ...state,
          money: state.money - fee,
          economy: {
            ...state.economy,
            totalOpexSpent: state.economy.totalOpexSpent + fee,
          },
          sla: {
            ...state.sla,
            reputation: nextReputation,
          },
          contracts: {
            ...state.contracts,
            activeContracts: nextActiveContracts,
            breachedCount: state.contracts.breachedCount + 1,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'ADVANCE_ERA': {
      if (
        !state.eraProgress.canAdvance ||
        state.eraProgress.targetEra === null
      ) {
        return rejectAction(
          state,
          action,
          'Aún no se cumplen los hitos necesarios para avanzar de Era',
        );
      }

      const nextEra = state.eraProgress.targetEra;
      const nextRoomTier = Math.max(
        state.room.roomTier,
        nextEra,
        modifiers.minRoomTier,
      ) as RoomTier;

      let rngState = state.rngState;
      const rng: Rng = () => {
        const step = nextPrngStep(rngState);
        rngState = step.nextState;
        return step.value;
      };

      const rolled = rollContractOffers({
        tick: state.tick,
        currentEra: nextEra,
        reputation: state.sla.reputation,
        activeContracts: state.contracts.activeContracts,
        clientTrust: state.contracts.clientTrust,
        nextEntitySeq: state.nextEntitySeq,
        rng,
      });

      const nextTierCfg = getRoomTierConfig(
        nextRoomTier,
        nextEra,
        modifiers.minRoomTier,
      );
      const eraMilestoneBonus =
        nextEra === 2 ? 2000 : nextEra === 3 ? 5000 : 8000;
      const nextMoney = state.money + eraMilestoneBonus;

      const nextEra2Progress = computeEra2Progress({
        servedRpsHistory: state.era2Progress.servedRpsHistory,
        sustainedRpsTicks: 0,
        rollingSla: state.sla.rollingSla,
        reputation: state.sla.reputation,
        money: nextMoney,
        completedTechIds: state.research.completedTechIds,
      });
      const nextEraProgress = computeEraProgress({
        currentEra: nextEra,
        rollingServedRps: nextEra2Progress.rollingServedRps,
        sustainedRpsTicks: 0,
        rollingSla: state.sla.rollingSla,
        reputation: state.sla.reputation,
        money: nextMoney,
        completedTechIds: state.research.completedTechIds,
      });

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'system',
        `¡ERA ${nextEra} ACTIVA! (+$${eraMilestoneBonus} bono de hito). Sala expandida a ${nextTierCfg.name} (${nextTierCfg.maxCabinets} armarios, ${nextTierCfg.maxCoolingSlots} A/C, ${nextTierCfg.maxActiveContracts} contratos simultáneos).`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        `¡ERA ${nextEra}! +$${eraMilestoneBonus}`,
        'success',
      );

      return acceptAction(
        {
          ...state,
          currentEra: nextEra,
          status: 'running',
          money: nextMoney,
          economy: {
            ...state.economy,
            totalRevenueEarned:
              state.economy.totalRevenueEarned + eraMilestoneBonus,
          },
          rngState,
          nextEntitySeq: rolled.nextEntitySeq,
          room: {
            ...state.room,
            roomTier: nextRoomTier,
          },
          contracts: {
            ...state.contracts,
            availableOffers: rolled.offers,
            nextOfferRefreshTick: state.tick + CONTRACTS_CONFIG.offerRefreshTicks,
          },
          era2Progress: nextEra2Progress,
          eraProgress: nextEraProgress,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'ADVANCE_ONBOARDING_STEP': {
      if (state.onboarding.completed || state.onboarding.skipped) {
        return acceptAction(state, action);
      }
      const targetStep = action.stepId ?? state.onboarding.currentStepId;
      if (!targetStep || !ONBOARDING_STEP_ORDER.includes(targetStep)) {
        return rejectAction(state, action, 'Invalid or missing onboarding step');
      }
      const nextOnboarding = markOnboardingStepCompleted(
        state.onboarding,
        targetStep,
      );
      return acceptAction(
        {
          ...state,
          onboarding: nextOnboarding,
        },
        action,
      );
    }

    case 'SKIP_ONBOARDING': {
      return acceptAction(
        {
          ...state,
          onboarding: {
            ...state.onboarding,
            completed: false,
            skipped: true,
            currentStepId: null,
          },
        },
        action,
      );
    }

    case 'COMPLETE_ONBOARDING': {
      return acceptAction(
        {
          ...state,
          onboarding: {
            completed: true,
            skipped: false,
            currentStepId: null,
            completedStepIds: [...ONBOARDING_STEP_ORDER],
          },
        },
        action,
      );
    }

    case 'SET_DIFFICULTY': {
      const profile = DIFFICULTY_PROFILES_BY_ID[action.difficulty];
      if (!profile) {
        return rejectAction(
          state,
          action,
          `Unknown difficulty profile: ${String(action.difficulty)}`,
        );
      }
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'system',
        `Perfil de ritmo cambiado a ${profile.label}.`,
      );
      return acceptAction(
        {
          ...state,
          difficulty: profile.id,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'TOGGLE_AUTO_LOAD_SHEDDING': {
      const nextEnabled =
        action.enabled !== undefined
          ? action.enabled
          : !state.room.autoLoadSheddingEnabled;
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'power',
        nextEnabled
          ? 'Protección Auto Load-Shedding activada (reduce OC/Eco antes de saltar el diferencial).'
          : 'Protección Auto Load-Shedding desactivada.',
      );
      return acceptAction(
        {
          ...state,
          room: {
            ...state.room,
            autoLoadSheddingEnabled: nextEnabled,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'RESET_ALL_OVERCLOCK': {
      const hadOc = state.hardware.some(
        (u) => u.category === 'compute' && u.overclockTier > 0,
      );
      if (!hadOc) {
        return rejectAction(
          state,
          action,
          'Todos los servidores ya están en frecuencia Stock (1.0x)',
        );
      }
      const hardware = state.hardware.map((u) =>
        u.category === 'compute' && u.overclockTier > 0
          ? { ...u, overclockTier: 0 as const }
          : u,
      );
      const racks = syncRacksUsage(state.racks, hardware, state.pendingDeliveries);
      const usage = computeRoomResourceUsage(
        hardware,
        state.pendingDeliveries,
        modifiers,
        state.activeIncidents,
        racks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const room = applyUsageToRoom(state.room, usage, state.activeWorldEvent);
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'power',
        'Bulk Ops: Overclock reseteado a Stock (1.0x) en todos los servidores.',
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        'OC → 1.0x Global',
        'info',
      );
      return acceptAction(
        {
          ...state,
          hardware,
          racks,
          room,
          totalPowerWatts: room.currentPowerWatts,
          energyCostPerTick: usage.energyCostPerTick,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'INSTALL_ALL_DELIVERIES': {
      const doorDeliveries = state.pendingDeliveries.filter(
        (d) => d.status === 'DELIVERED_AT_DOOR',
      );
      if (doorDeliveries.length === 0) {
        return rejectAction(
          state,
          action,
          'No hay entregas esperando en puerta para instalar',
        );
      }
      if (state.engineer.lockoutRemainingTicks > 0) {
        return rejectAction(
          state,
          action,
          'El ingeniero está recuperándose de burnout; inténtalo en unos ticks',
        );
      }
      // If engineer is busy with another task, simply activate the auto-install queue
      if (state.engineer.activeTask !== null) {
        const logRes = appendLog(
          state.logs,
          state.nextLogId,
          state.maxLogEntries,
          state.tick,
          'INFO',
          'logistics',
          `Cola de instalación automática activada (${doorDeliveries.length} cajas en puerta).`,
        );
        return acceptAction(
          {
            ...state,
            autoInstallQueueActive: true,
            logs: logRes.logs,
            nextLogId: logRes.nextLogId,
          },
          action,
        );
      }
      const firstDelivery = doorDeliveries[0];
      const item = HARDWARE_BY_ID[firstDelivery.hardwareId];
      const band = getBurnoutBand(
        state.engineer.burnout,
        state.engineer.lockoutRemainingTicks,
      );
      const scaledTicks = Math.max(
        1,
        Math.ceil(item.installTicks * band.actionDurationMultiplier),
      );
      const pendingDeliveries = state.pendingDeliveries.map((d) =>
        d.id === firstDelivery.id
          ? {
              ...d,
              status: 'INSTALLING' as const,
              totalInstallTicks: scaledTicks,
              remainingInstallTicks: scaledTicks,
            }
          : d,
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'logistics',
        `Instalación en lote iniciada (${doorDeliveries.length} equipos en puerta).`,
      );
      return acceptAction(
        {
          ...state,
          autoInstallQueueActive: doorDeliveries.length > 1,
          pendingDeliveries,
          engineer: {
            ...state.engineer,
            activeTask: {
              kind: 'install_hardware',
              label: `Instalar ${item.name}`,
              targetHardwareId: null,
              targetDeliveryId: firstDelivery.id,
              targetIncidentId: null,
              startedAtTick: state.tick,
              baseDurationTicks: item.installTicks,
              totalTicks: scaledTicks,
              remainingTicks: scaledTicks,
              hasRetried: false,
            },
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'MAINTAIN_RACK': {
      if (state.engineer.lockoutRemainingTicks > 0) {
        return rejectAction(
          state,
          action,
          'El ingeniero está en lockout por burnout',
        );
      }
      const isCoolingSweep = action.rackId === '__cooling__';
      const candidates = state.hardware.filter((u) => {
        if (!isHardwareOperational(u.status) || u.maintenanceCooldownRemaining > 0) {
          return false;
        }
        return isCoolingSweep ? u.category === 'cooling' : u.rackId === action.rackId;
      });
      if (candidates.length === 0) {
        return rejectAction(
          state,
          action,
          isCoolingSweep
            ? 'Todas las unidades de climatización están recién mantenidas'
            : 'No hay equipos elegibles para mantenimiento en este rack',
        );
      }
      const candidateIds = new Set(candidates.map((u) => u.id));
      let nextTempC = state.room.temperatureC;
      const hardware = state.hardware.map((u) => {
        if (!candidateIds.has(u.id)) return u;
        const spec = HARDWARE_BY_ID[u.hardwareId];
        if (u.category === 'compute' && spec.specs.kind === 'compute') {
          const baseGb = spec.specs.diskGb * spec.specs.baseDiskUsedRatio;
          return {
            ...u,
            diskUsedGb: baseGb,
            diskUsedRatio: spec.specs.baseDiskUsedRatio,
            diskWarningLogged: false,
            maintenanceCooldownRemaining: MAINTENANCE_CONFIG.computeCooldownTicks,
            maintenanceBoostRemainingTicks:
              MAINTENANCE_CONFIG.computeBoostDurationTicks,
          };
        }
        if (u.category === 'cooling') {
          nextTempC = Math.max(
            THERMAL_CONFIG.ambientTempC,
            nextTempC - MAINTENANCE_CONFIG.coolingTempDropC * 0.5,
          );
          return {
            ...u,
            filterHealth: 100,
            maintenanceCooldownRemaining: MAINTENANCE_CONFIG.coolingCooldownTicks,
            maintenanceBoostRemainingTicks:
              MAINTENANCE_CONFIG.coolingBoostDurationTicks,
          };
        }
        if (u.category === 'network') {
          return {
            ...u,
            maintenanceCooldownRemaining: MAINTENANCE_CONFIG.networkCooldownTicks,
            maintenanceBoostRemainingTicks:
              MAINTENANCE_CONFIG.networkBoostDurationTicks,
          };
        }
        return {
          ...u,
          maintenanceCooldownRemaining: MAINTENANCE_CONFIG.powerCooldownTicks,
          maintenanceBoostRemainingTicks:
            MAINTENANCE_CONFIG.powerBoostDurationTicks,
        };
      });
      const diffProfile =
        DIFFICULTY_PROFILES_BY_ID[state.difficulty] ??
        DIFFICULTY_PROFILES_BY_ID[DEFAULT_DIFFICULTY_ID];
      const burnoutCost = Math.min(
        6,
        Math.max(1, Math.round(candidates.length * 1.5 * diffProfile.burnoutCostMultiplier)),
      );
      const nextBurnout = Math.min(
        BURNOUT_CONFIG.maxBurnout - 1,
        state.engineer.burnout + burnoutCost,
      );
      const nextBand = getBurnoutBand(
        nextBurnout,
        state.engineer.lockoutRemainingTicks,
      );
      const thermalBand = getThermalBand(
        nextTempC,
        state.room.thermalShutdownActive,
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'maintenance',
        `Mantenimiento en lote completado (${candidates.length} equipos, +${burnoutCost} estrés).`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        `Mantenimiento lote (${candidates.length})`,
        isCoolingSweep ? 'cooling' : 'success',
      );
      return acceptAction(
        {
          ...state,
          hardware,
          room: {
            ...state.room,
            temperatureC: nextTempC,
            thermalState: thermalBand.id,
          },
          engineer: {
            ...state.engineer,
            burnout: nextBurnout,
            stateId: nextBand.id,
            lastManualActionTick: state.tick,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'RESOLVE_FINANCIAL_CRISIS': {
      if (!state.financialCrisis.active) {
        return rejectAction(
          state,
          action,
          'No hay ninguna crisis financiera activa que resolver',
        );
      }
      const eraScale = Math.max(1, state.currentEra);
      let nextMoney = state.money;
      let nextLoanBalance = state.economy.activeLoanBalance;
      let nextRestructuringTicks =
        state.economy.restructuringBoostRemainingTicks;
      let nextContracts = state.contracts;
      let nextHardware = state.hardware;
      let nextRoom = state.room;
      let nextVcMilestone = state.financialCrisis.vcMilestone;
      let summaryLog = '';
      let feedbackText = '';

      if (action.option === 'bridge_loan') {
        const injection = Math.max(
          BAILOUT_CONFIG.bridgeLoanBaseCash * eraScale,
          Math.abs(Math.min(0, state.money)) +
            BAILOUT_CONFIG.bridgeLoanMinHeadroom * eraScale,
        );
        const debtAdded = Math.round(
          injection * BAILOUT_CONFIG.bridgeLoanInterestMultiplier,
        );
        nextMoney = Math.round((state.money + injection) * 100) / 100;
        nextLoanBalance = Math.round((nextLoanBalance + debtAdded) * 100) / 100;
        summaryLog = `Rescate aprobado — Préstamo Puente: +$${Math.round(injection)} en caja (deuda total $${Math.round(nextLoanBalance)}, amortizable solo al 20% de ticks en positivo).`;
        feedbackText = `Préstamo +$${Math.round(injection)}`;
      } else if (action.option === 'vc_bridge_round') {
        const injection = Math.max(
          BAILOUT_CONFIG.vcRoundBaseCash * eraScale,
          Math.abs(Math.min(0, state.money)) +
            BAILOUT_CONFIG.vcRoundMinHeadroom * eraScale,
        );
        nextMoney = Math.round((state.money + injection) * 100) / 100;
        nextVcMilestone = {
          remainingTicks: BAILOUT_CONFIG.vcMilestoneDurationTicks,
          targetSla: BAILOUT_CONFIG.vcMilestoneTargetSla,
          availabilitySum: 0,
          availabilitySamples: 0,
        };
        summaryLog = `Rescate aprobado — Ronda Puente VC: +$${Math.round(injection)} sin deuda (hito del consejo: SLA >= ${Math.round(BAILOUT_CONFIG.vcMilestoneTargetSla * 100)}% durante ${BAILOUT_CONFIG.vcMilestoneDurationTicks}t).`;
        feedbackText = `Ronda VC +$${Math.round(injection)}`;
      } else if (action.option === 'restructuring') {
        const floorTarget = BAILOUT_CONFIG.restructuringBaseFloor * eraScale;
        nextMoney = Math.max(state.money, floorTarget);
        nextRestructuringTicks = BAILOUT_CONFIG.restructuringBoostDurationTicks;
        // Cancel risky non-starter commercial contracts with $0 penalty to stop OPEX/SLA bleeding
        nextContracts = {
          ...state.contracts,
          activeContracts: state.contracts.activeContracts.filter(
            (c) => c.isStarterBaseline,
          ),
        };
        // Drop all OC to 0 and turn on Eco Mode to slash OPEX immediately
        nextHardware = state.hardware.map((u) =>
          u.category === 'compute' && u.overclockTier > 0
            ? { ...u, overclockTier: 0 as const }
            : u,
        );
        const racks = syncRacksUsage(
          state.racks,
          nextHardware,
          state.pendingDeliveries,
        );
        const ecoRoom: RoomState = {
          ...state.room,
          ecoModeActive: true,
          isBreakerTripped: false,
          overloadTicks: 0,
          overloadCountdownTicks: 0,
        };
        const usage = computeRoomResourceUsage(
          nextHardware,
          state.pendingDeliveries,
          modifiers,
          state.activeIncidents,
          racks,
          buildUsageOptions(ecoRoom, state.activeWorldEvent),
        );
        nextRoom = applyUsageToRoom(ecoRoom, usage, state.activeWorldEvent);
        summaryLog = `Reestructuración aplicada: contratos comerciales rescindidos sin multa, caja saneada a $${Math.round(nextMoney)}, Eco activado y liquidación de hardware al 75% durante ${nextRestructuringTicks}t.`;
        feedbackText = `Saneado: $${Math.round(nextMoney)} (75% venta)`;
      } else {
        return rejectAction(
          state,
          action,
          `Unknown bailout option: ${String(action.option)}`,
        );
      }

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'finance',
        summaryLog,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        feedbackText,
        'success',
      );
      const nextRacks = syncRacksUsage(
        state.racks,
        nextHardware,
        state.pendingDeliveries,
      );

      return acceptAction(
        {
          ...state,
          status: 'running',
          speed: state.speed === 0 ? 1 : state.speed,
          gameOverReason: null,
          money: nextMoney,
          hardware: nextHardware,
          racks: nextRacks,
          room: nextRoom,
          contracts: nextContracts,
          economy: {
            ...state.economy,
            overdraftTicks: 0,
            activeLoanBalance: nextLoanBalance,
            restructuringBoostRemainingTicks: nextRestructuringTicks,
            bailoutCount: state.economy.bailoutCount + 1,
          },
          financialCrisis: {
            active: false,
            triggeredAtTick: null,
            vcMilestone: nextVcMilestone,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'TOGGLE_RUNBOOK_RULE': {
      const def = RUNBOOKS_BY_ID[action.ruleId];
      if (!def) {
        return rejectAction(state, action, `Runbook desconocido: ${action.ruleId}`);
      }
      if (
        !isRunbookUnlocked(
          action.ruleId,
          state.currentEra,
          state.research.completedTechIds,
        )
      ) {
        return rejectAction(
          state,
          action,
          `Runbook bloqueado: requiere investigar ${def.requiredTechId ?? `Era ${def.minEra}`}`,
        );
      }
      const currentlyEnabled = state.automation.enabledRuleIds.includes(
        action.ruleId,
      );
      const nextEnabled =
        action.enabled !== undefined ? action.enabled : !currentlyEnabled;
      const nextEnabledIds = nextEnabled
        ? Array.from(new Set([...state.automation.enabledRuleIds, action.ruleId]))
        : state.automation.enabledRuleIds.filter((id) => id !== action.ruleId);

      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'runbook',
        `Runbook "${def.name}" ${nextEnabled ? 'ACTIVADO' : 'PAUSADO'}.`,
      );
      return acceptAction(
        {
          ...state,
          automation: {
            ...state.automation,
            enabledRuleIds: nextEnabledIds,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'REORDER_RUNBOOK_RULE': {
      const currentOrder =
        state.automation.rulePriorityOrder.length > 0
          ? [...state.automation.rulePriorityOrder]
          : [...ALL_RUNBOOK_IDS];
      const idx = currentOrder.indexOf(action.ruleId);
      if (idx < 0) {
        return rejectAction(state, action, `Runbook no encontrado: ${action.ruleId}`);
      }
      const targetIdx = action.direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= currentOrder.length) {
        return rejectAction(state, action, 'Ya está en el límite de prioridad.');
      }
      const [moved] = currentOrder.splice(idx, 1);
      currentOrder.splice(targetIdx, 0, moved);
      return acceptAction(
        {
          ...state,
          automation: {
            ...state.automation,
            rulePriorityOrder: currentOrder,
          },
        },
        action,
      );
    }

    case 'HIRE_CREW_MEMBER': {
      const roleDef = CREW_ROLES_BY_ID[action.roleId];
      if (!roleDef) {
        return rejectAction(state, action, `Rol desconocido: ${action.roleId}`);
      }
      if (state.currentEra < roleDef.minEra) {
        return rejectAction(
          state,
          action,
          `${roleDef.title} disponible desde Era ${roleDef.minEra}.`,
        );
      }
      if (state.crew.members.some((m) => m.roleId === action.roleId)) {
        return rejectAction(
          state,
          action,
          `${roleDef.title} ya está en tu equipo.`,
        );
      }
      const maxSlots = getMaxCrewSlots(state.room.roomTier);
      if (state.crew.members.length >= maxSlots) {
        return rejectAction(
          state,
          action,
          `Equipo lleno (${state.crew.members.length}/${maxSlots} plazas en Tier ${state.room.roomTier}).`,
        );
      }
      if (state.money < roleDef.hireCost) {
        return rejectAction(
          state,
          action,
          `Fondos insuficientes para contratar a ${roleDef.defaultName} ($${roleDef.hireCost}).`,
        );
      }

      const member = {
        id: `crew_${state.nextEntitySeq}`,
        roleId: roleDef.id,
        name: roleDef.defaultName,
        hiredAtTick: state.tick,
        shiftMode: 'active' as const,
        fatigue: 0,
        onBreakTicks: 0,
        activeTaskKind: null,
        activeTaskLabel: 'Incorporándose al CPD',
        taskRemainingTicks: 0,
        targetHardwareId: null,
      };
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'crew',
        `Contratado ${roleDef.defaultName} (${roleDef.title}) — -$${roleDef.hireCost} · $${roleDef.salaryPerTick.toFixed(2)}/t.`,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        `+${roleDef.title}`,
        'success',
      );
      return acceptAction(
        {
          ...state,
          money: state.money - roleDef.hireCost,
          nextEntitySeq: state.nextEntitySeq + 1,
          crew: {
            ...state.crew,
            members: [...state.crew.members, member],
          },
          economy: {
            ...state.economy,
            totalCapexSpent: state.economy.totalCapexSpent + roleDef.hireCost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
      );
    }

    case 'FIRE_CREW_MEMBER': {
      const target = state.crew.members.find((m) => m.id === action.memberId);
      if (!target) {
        return rejectAction(state, action, 'Especialista no encontrado.');
      }
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'crew',
        `${target.name} deja el turno en el CPD.`,
      );
      return acceptAction(
        {
          ...state,
          crew: {
            ...state.crew,
            members: state.crew.members.filter((m) => m.id !== action.memberId),
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
      );
    }

    case 'SET_CREW_SHIFT': {
      const target = state.crew.members.find((m) => m.id === action.memberId);
      if (!target) {
        return rejectAction(state, action, 'Especialista no encontrado.');
      }
      return acceptAction(
        {
          ...state,
          crew: {
            ...state.crew,
            members: state.crew.members.map((m) =>
              m.id === action.memberId
                ? {
                    ...m,
                    shiftMode: action.shiftMode,
                    activeTaskKind:
                      action.shiftMode === 'rest' ? null : m.activeTaskKind,
                    activeTaskLabel:
                      action.shiftMode === 'rest'
                        ? 'En descanso (50% salario)'
                        : 'Retomando guardia',
                    taskRemainingTicks:
                      action.shiftMode === 'rest' ? 0 : m.taskRemainingTicks,
                    targetHardwareId:
                      action.shiftMode === 'rest' ? null : m.targetHardwareId,
                  }
                : m,
            ),
          },
        },
        action,
      );
    }

    case 'COMPLETE_POSTMORTEM': {
      const res = resolvePostmortemTakeaway({
        postmortems: state.postmortems,
        postmortemId: action.postmortemId,
        takeawayId: action.takeawayId,
        research: state.research,
        money: state.money,
        reputation: state.sla.reputation,
      });
      if (!res.accepted) {
        return rejectAction(state, action, res.summary);
      }
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'postmortem',
        res.summary,
      );
      const fbRes = appendFeedback(
        state.recentFeedback,
        state.nextFeedbackId,
        state.tick,
        'room',
        null,
        res.summary,
        'success',
      );
      return acceptAction(
        {
          ...state,
          money: res.money,
          research: res.research,
          sla: {
            ...state.sla,
            reputation: res.reputation,
          },
          postmortems: res.postmortems,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
          recentFeedback: fbRes.recentFeedback,
          nextFeedbackId: fbRes.nextFeedbackId,
        },
        action,
        res.summary,
      );
    }

    case 'DEPLOY_IAC_BLUEPRINT': {
      if (!modifiers.iacBlueprintUnlocked) {
        return rejectAction(
          state,
          action,
          'Investiga "Blueprints IaC" (Era 3) para desplegar plantillas en 1 toque',
        );
      }
      const presetNodeId: HardwareId =
        action.preset === 'ai_gpu_rack'
          ? 'hw_gpu_ai_cluster'
          : 'hw_k8s_worker_node';
      const nodeSpec = HARDWARE_BY_ID[presetNodeId];
      if (
        nodeSpec.requiredTechId !== null &&
        !state.research.completedTechIds.includes(nodeSpec.requiredTechId)
      ) {
        return rejectAction(
          state,
          action,
          `Investiga ${TECH_BY_ID[nodeSpec.requiredTechId]?.name ?? nodeSpec.requiredTechId} para este Blueprint`,
        );
      }
      if (state.racks.length >= campusCap.maxCabinets) {
        return rejectAction(
          state,
          action,
          `Límite de armarios alcanzado (${campusCap.maxCabinets})`,
        );
      }

      const cabSpec = RACK_CABINETS_BY_ID.hw_rack_cabinet_5u;
      const torSpec = HARDWARE_BY_ID.hw_switch_gigabit;
      const rawTotal =
        getEffectiveHardwarePrice(cabSpec.purchaseCost, state.activeWorldEvent) +
        getEffectiveHardwarePrice(torSpec.purchaseCost, state.activeWorldEvent) +
        getEffectiveHardwarePrice(nodeSpec.purchaseCost, state.activeWorldEvent) *
          2;
      const totalCost = Math.round(
        rawTotal * (1 - IAC_BLUEPRINT_CONFIG.discountRatio),
      );

      if (state.money < totalCost) {
        return rejectAction(
          state,
          action,
          `Fondos insuficientes para Blueprint IaC ($${totalCost.toLocaleString()})`,
        );
      }

      let nextEntitySeq = state.nextEntitySeq;
      const newRack = createRackCabinetInstance(
        'hw_rack_cabinet_5u',
        nextEntitySeq++,
        state.tick,
      );
      const makeDelivery = (hardwareId: HardwareId): PendingDelivery => {
        const spec = HARDWARE_BY_ID[hardwareId];
        const fastTicks = Math.max(
          2,
          Math.round(spec.deliveryTicks * IAC_BLUEPRINT_CONFIG.deliverySpeedMultiplier),
        );
        return {
          id: `deliv_${nextEntitySeq++}`,
          hardwareId,
          status: 'IN_TRANSIT',
          targetRackId: newRack.id,
          orderedAtTick: state.tick,
          totalDeliveryTicks: fastTicks,
          remainingTicks: fastTicks,
          totalInstallTicks: Math.max(1, spec.installTicks),
          remainingInstallTicks: Math.max(1, spec.installTicks),
        };
      };

      const newDeliveries: PendingDelivery[] = [
        makeDelivery('hw_switch_gigabit'),
        makeDelivery(presetNodeId),
        makeDelivery(presetNodeId),
      ];
      const nextRacks = syncRacksUsage(
        [...state.racks, newRack],
        state.hardware,
        [...state.pendingDeliveries, ...newDeliveries],
      );
      const usage = computeRoomResourceUsage(
        state.hardware,
        [...state.pendingDeliveries, ...newDeliveries],
        modifiers,
        state.activeIncidents,
        nextRacks,
        buildUsageOptions(state.room, state.activeWorldEvent),
      );
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'INFO',
        'iac',
        `Blueprint IaC desplegado (${action.preset}): ${newRack.id} + ToR GbE + 2x ${nodeSpec.name} (-$${totalCost}, 10% dto., envío 2x).`,
      );
      return acceptAction(
        {
          ...state,
          money: Math.round((state.money - totalCost) * 100) / 100,
          nextEntitySeq,
          racks: nextRacks,
          pendingDeliveries: [...state.pendingDeliveries, ...newDeliveries],
          totalPowerWatts: usage.currentPowerWatts,
          maxPowerWatts: usage.contractedGridWatts,
          energyCostPerTick: usage.energyCostPerTick,
          room: applyUsageToRoom(state.room, usage, state.activeWorldEvent),
          economy: {
            ...state.economy,
            totalCapexSpent: state.economy.totalCapexSpent + totalCost,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
        `Blueprint IaC ${action.preset} en marcha (-$${totalCost})`,
      );
    }

    case 'PRESTIGE_NEW_CAMPUS': {
      if (state.currentEra < 4) {
        return rejectAction(
          state,
          action,
          'Alcanza la Era 4 (IaC & GitOps) para inaugurar un Nuevo Campus (Prestigio)',
        );
      }
      const nextCampusCount = state.prestige.campusCount + 1;
      const nextPrestige = {
        campusCount: nextCampusCount,
        totalLifetimeErasCompleted:
          state.prestige.totalLifetimeErasCompleted + 3,
      };
      const bonuses = getPrestigeBonuses(nextPrestige);
      const fresh = createInitialState({
        seed: (state.rngState ^ (nextCampusCount * 7919)) >>> 0,
        difficulty: state.difficulty,
        saveEpoch: state.saveEpoch + 1,
        initialBudget: ECONOMY_CONFIG.initialBudget + bonuses.startingBudgetBonus,
      });
      const logRes = appendLog(
        fresh.logs,
        fresh.nextLogId,
        fresh.maxLogEntries,
        0,
        'INFO',
        'prestige',
        `Nuevo Campus #${nextCampusCount} inaugurado — +${Math.round((bonuses.revenueMultiplier - 1) * 100)}% ingresos y velocidad I+D permanente.`,
      );
      return acceptAction(
        {
          ...fresh,
          achievements: state.achievements,
          prestige: nextPrestige,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
        `Nuevo Campus #${nextCampusCount} iniciado`,
      );
    }

    case 'APPLY_OFFLINE_HANDOVER': {
      const evalRes = evaluateOfflineHandover(state, action.elapsedSeconds);
      if (!evalRes.ok) {
        return rejectAction(state, action, evalRes.message);
      }
      const updated = evalRes.state;
      const rep = evalRes.report;
      const logRes = appendLog(
        updated.logs,
        updated.nextLogId,
        updated.maxLogEntries,
        updated.tick,
        'ECON',
        'shift',
        `Parte de Cambio de Turno: +$${rep.moneyEarned.toFixed(0)} en ${rep.shiftTicks}t de guardia (${Math.round(rep.efficiencyRatio * 100)}% ef., 0 incidentes).`,
      );
      return acceptAction(
        {
          ...updated,
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
        `Relevo aplicado (+$${rep.moneyEarned.toFixed(0)})`,
      );
    }

    case 'DISMISS_OFFLINE_HANDOVER': {
      return acceptAction(
        {
          ...state,
          offlineHandover: {
            ...state.offlineHandover,
            pendingReport: null,
          },
        },
        action,
        'Turno asumido',
      );
    }

    case 'CLAIM_OKR_REWARD': {
      const activeOkr = state.okrs.activeOkr;
      if (!activeOkr || !activeOkr.completed) {
        return rejectAction(
          state,
          action,
          'El OKR de Sprint actual aún no se ha completado',
        );
      }
      const def = SPRINT_OKRS_BY_ID[activeOkr.okrId];
      const nextCompletedIds = state.okrs.completedIds.includes(def.id)
        ? state.okrs.completedIds
        : [...state.okrs.completedIds, def.id];
      const nextRep = Math.max(
        SLA_CONFIG.minReputation,
        Math.min(SLA_CONFIG.maxReputation, state.sla.reputation + def.rewardReputation),
      );
      const nextOkr = pickNextOkr({
        currentEra: state.currentEra,
        completedIds: nextCompletedIds,
        currentOkrId: def.id,
        tick: state.tick + 1,
        contractsCompleted: state.contracts.completedCount,
        totalAutoExecutions: state.automation.totalAutoExecutions,
        totalIncidentsResolved: state.achievements.counters.totalIncidentsResolved,
        totalRevenue: state.economy.totalRevenueEarned,
        completedTechCount: state.research.completedTechIds.length,
      });
      const logRes = appendLog(
        state.logs,
        state.nextLogId,
        state.maxLogEntries,
        state.tick,
        'ECON',
        'okr',
        `OKR completado: "${def.title}" (+$${def.rewardMoney}, +${def.rewardReputation} rep).`,
      );
      return acceptAction(
        {
          ...state,
          money: Math.round((state.money + def.rewardMoney) * 100) / 100,
          sla: { ...state.sla, reputation: nextRep },
          economy: {
            ...state.economy,
            totalRevenueEarned: state.economy.totalRevenueEarned + def.rewardMoney,
          },
          okrs: {
            activeOkr: nextOkr,
            completedCount: state.okrs.completedCount + 1,
            completedIds: nextCompletedIds,
          },
          logs: logRes.logs,
          nextLogId: logRes.nextLogId,
        },
        action,
        `OKR "${def.title}" cobrado (+$${def.rewardMoney})`,
      );
    }

    case 'SKIP_OKR': {
      const prevId = state.okrs.activeOkr?.okrId ?? null;
      const nextOkr = pickNextOkr({
        currentEra: state.currentEra,
        completedIds: state.okrs.completedIds,
        currentOkrId: prevId,
        tick: state.tick + 3,
        contractsCompleted: state.contracts.completedCount,
        totalAutoExecutions: state.automation.totalAutoExecutions,
        totalIncidentsResolved: state.achievements.counters.totalIncidentsResolved,
        totalRevenue: state.economy.totalRevenueEarned,
        completedTechCount: state.research.completedTechIds.length,
      });
      return acceptAction(
        {
          ...state,
          okrs: {
            ...state.okrs,
            activeOkr: nextOkr,
          },
        },
        action,
        'OKR cambiado sin penalización',
      );
    }
  }
}

export interface EngineerStepResult {
  readonly engineer: EngineerState;
  readonly hardware: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly nextEntitySeq: number;
  readonly activeIncidents: readonly ActiveIncident[];
  readonly incidentCooldowns: Readonly<Record<IncidentId, number>>;
  readonly globalIncidentCooldownTicks: number;
  readonly room: RoomState;
  readonly traffic: TrafficState;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
  readonly completedInstall: boolean;
}

/**
 * Advances the engineer's lockout countdown, active manual task completion (including fatigue
 * mistake retries), micro-break & desk-rest cooldowns, per-hardware maintenance timers,
 * and passive burnout recovery.
 */
export function advanceEngineerStep(params: {
  readonly tick: number;
  readonly engineer: EngineerState;
  readonly hardware: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly nextEntitySeq: number;
  readonly activeIncidents: readonly ActiveIncident[];
  readonly incidentCooldowns: Readonly<Record<IncidentId, number>>;
  readonly globalIncidentCooldownTicks?: number;
  readonly room: RoomState;
  readonly traffic: TrafficState;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
  readonly rng: Rng;
}): EngineerStepResult {
  const { tick, maxLogEntries, rng } = params;
  let engineer = params.engineer;
  let hardware = params.hardware.map((unit) =>
    unit.maintenanceCooldownRemaining > 0 ||
    unit.maintenanceBoostRemainingTicks > 0 ||
    unit.powerToggleCooldownRemaining > 0
      ? {
          ...unit,
          maintenanceCooldownRemaining: Math.max(
            0,
            unit.maintenanceCooldownRemaining - 1,
          ),
          maintenanceBoostRemainingTicks: Math.max(
            0,
            unit.maintenanceBoostRemainingTicks - 1,
          ),
          powerToggleCooldownRemaining: Math.max(
            0,
            unit.powerToggleCooldownRemaining - 1,
          ),
        }
      : unit,
  );
  let pendingDeliveries = [...params.pendingDeliveries];
  let nextEntitySeq = params.nextEntitySeq;
  let activeIncidents = [...params.activeIncidents];
  const incidentCooldowns: Record<IncidentId, number> = {
    ...params.incidentCooldowns,
  };
  let globalIncidentCooldownTicks = params.globalIncidentCooldownTicks ?? 0;
  let room = params.room;
  let traffic = params.traffic;
  let logs = params.logs;
  let nextLogId = params.nextLogId;
  let recentFeedback = params.recentFeedback;
  let nextFeedbackId = params.nextFeedbackId;
  let completedInstall = false;

  // Decrement micro-break & desk quick-rest cooldowns
  if (
    engineer.microBreakCooldownRemaining > 0 ||
    engineer.deskRestCooldownRemaining > 0
  ) {
    engineer = {
      ...engineer,
      microBreakCooldownRemaining: Math.max(
        0,
        engineer.microBreakCooldownRemaining - 1,
      ),
      deskRestCooldownRemaining: Math.max(
        0,
        engineer.deskRestCooldownRemaining - 1,
      ),
    };
  }

  // 1. Handle burnout lockout recovery
  if (engineer.lockoutRemainingTicks > 0) {
    const nextLockout = engineer.lockoutRemainingTicks - 1;
    if (nextLockout <= 0) {
      const recoveredBurnout = BURNOUT_CONFIG.lockoutRecoveryBurnout;
      const band = getBurnoutBand(recoveredBurnout, 0);
      engineer = {
        ...engineer,
        burnout: recoveredBurnout,
        stateId: band.id,
        lockoutRemainingTicks: 0,
      };
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        tick,
        'INFO',
        'engineer',
        `Recovered from burnout lockout (burnout now ${recoveredBurnout})`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    } else {
      engineer = {
        ...engineer,
        lockoutRemainingTicks: nextLockout,
        stateId: 'lockout',
      };
    }

    return {
      engineer,
      hardware,
      pendingDeliveries,
      nextEntitySeq,
      activeIncidents,
      incidentCooldowns,
      globalIncidentCooldownTicks,
      room,
      traffic,
      logs,
      nextLogId,
      recentFeedback,
      nextFeedbackId,
      completedInstall,
    };
  }

  // 2. Advance active manual task
  if (engineer.activeTask !== null) {
    const task = engineer.activeTask;
    const nextRemaining = task.remainingTicks - 1;

    if (nextRemaining > 0) {
      engineer = {
        ...engineer,
        activeTask: {
          ...task,
          remainingTicks: nextRemaining,
        },
      };
      if (task.targetDeliveryId) {
        pendingDeliveries = pendingDeliveries.map((d) =>
          d.id === task.targetDeliveryId
            ? { ...d, remainingInstallTicks: nextRemaining }
            : d,
        );
      }
    } else {
      // Check human mistake chance on physical/repair tasks (at most 1 retry per task)
      const currentBand = getBurnoutBand(engineer.burnout, 0);
      const isMistakeEligible =
        task.kind !== 'micro_break' &&
        task.kind !== 'enable_rate_limit' &&
        !task.hasRetried &&
        currentBand.humanMistakeChance > 0;

      if (isMistakeEligible && rng() < currentBand.humanMistakeChance) {
        const retryTicks = Math.max(1, Math.ceil(task.baseDurationTicks * 0.5));
        engineer = {
          ...engineer,
          activeTask: {
            ...task,
            remainingTicks: retryTicks,
            hasRetried: true,
          },
        };
        if (task.targetDeliveryId) {
          pendingDeliveries = pendingDeliveries.map((d) =>
            d.id === task.targetDeliveryId
              ? { ...d, remainingInstallTicks: retryTicks }
              : d,
          );
        }
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          'engineer',
          `Fatigue mistake during "${task.label}" — retrying (+${retryTicks}t)`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      } else {
        // Complete the task!
        const thermalBand = getThermalBand(
          room.temperatureC,
          room.thermalShutdownActive,
        );
        const isThrottling =
          !room.thermalShutdownActive && thermalBand.id === 'throttling';

        switch (task.kind) {
          case 'install_hardware': {
            if (task.targetDeliveryId) {
              const delivery = pendingDeliveries.find(
                (d) => d.id === task.targetDeliveryId,
              );
              if (delivery) {
                const mountedBase = createHardwareInstance(
                  delivery.hardwareId,
                  nextEntitySeq++,
                  delivery.orderedAtTick,
                  tick,
                  'ONLINE',
                  delivery.targetRackId,
                );
                const mountedUnit: HardwareInstance = {
                  ...mountedBase,
                  status: deriveHardwareStatus(
                    mountedBase,
                    activeIncidents,
                    room.thermalShutdownActive,
                    isThrottling,
                    room.isBreakerTripped,
                  ),
                };
                hardware.push(mountedUnit);
                pendingDeliveries = pendingDeliveries.filter(
                  (d) => d.id !== delivery.id,
                );

                const logRes = appendLog(
                  logs,
                  nextLogId,
                  maxLogEntries,
                  tick,
                  'INFO',
                  mountedUnit.hostname,
                  'Installation complete — unit online',
                );
                logs = logRes.logs;
                nextLogId = logRes.nextLogId;
                const fbRes = appendFeedback(
                  recentFeedback,
                  nextFeedbackId,
                  tick,
                  'hardware',
                  mountedUnit.id,
                  'Instalado · Online',
                  'success',
                );
                recentFeedback = fbRes.recentFeedback;
                nextFeedbackId = fbRes.nextFeedbackId;
              }
            } else {
              hardware = hardware.map((u) => {
                if (u.id !== task.targetHardwareId) return u;
                const installed: HardwareInstance = {
                  ...u,
                  installedAtTick: tick,
                  status: 'ONLINE',
                };
                return {
                  ...installed,
                  status: deriveHardwareStatus(
                    installed,
                    activeIncidents,
                    room.thermalShutdownActive,
                    isThrottling,
                    room.isBreakerTripped,
                  ),
                };
              });
              const installedUnit = hardware.find(
                (u) => u.id === task.targetHardwareId,
              );
              const logRes = appendLog(
                logs,
                nextLogId,
                maxLogEntries,
                tick,
                'INFO',
                installedUnit?.hostname ?? 'hardware',
                'Installation complete — unit online',
              );
              logs = logRes.logs;
              nextLogId = logRes.nextLogId;
              const fbRes = appendFeedback(
                recentFeedback,
                nextFeedbackId,
                tick,
                'hardware',
                task.targetHardwareId,
                'Instalado · Online',
                'success',
              );
              recentFeedback = fbRes.recentFeedback;
              nextFeedbackId = fbRes.nextFeedbackId;
            }
            completedInstall = true;
            break;
          }

          case 'clean_logs': {
            hardware = hardware.map((u) => {
              if (u.id !== task.targetHardwareId) return u;
              const spec = HARDWARE_BY_ID[u.hardwareId];
              const baseRatio =
                spec.specs.kind === 'compute'
                  ? spec.specs.baseDiskUsedRatio
                  : 0;
              const diskGb =
                spec.specs.kind === 'compute' ? spec.specs.diskGb : 0;
              const cleaned: HardwareInstance = {
                ...u,
                diskUsedGb: diskGb * baseRatio,
                diskUsedRatio: baseRatio,
                diskWarningLogged: false,
                status: 'ONLINE',
              };
              return {
                ...cleaned,
                status: deriveHardwareStatus(
                  cleaned,
                  activeIncidents,
                  room.thermalShutdownActive,
                  isThrottling,
                  room.isBreakerTripped,
                ),
              };
            });
            const cleanedUnit = hardware.find(
              (u) => u.id === task.targetHardwareId,
            );
            const logRes = appendLog(
              logs,
              nextLogId,
              maxLogEntries,
              tick,
              'INFO',
              cleanedUnit?.hostname ?? 'server',
              'Purged /var/log — disk space restored',
            );
            logs = logRes.logs;
            nextLogId = logRes.nextLogId;
            const fbRes = appendFeedback(
              recentFeedback,
              nextFeedbackId,
              tick,
              'hardware',
              task.targetHardwareId,
              'Logs OK',
              'success',
            );
            recentFeedback = fbRes.recentFeedback;
            nextFeedbackId = fbRes.nextFeedbackId;
            break;
          }

          case 'reboot_server': {
            hardware = hardware.map((u) => {
              if (u.id !== task.targetHardwareId) return u;
              const rebooted: HardwareInstance = {
                ...u,
                uptimeTicks: 0,
                memoryLeakRatio: 0,
                ramUsedRatio: COMPUTE_RESOURCE_CONFIG.baseRamRatio,
                rebootRemainingTicks: 0,
                ramWarningLogged: false,
                status: 'ONLINE',
              };
              return {
                ...rebooted,
                status: deriveHardwareStatus(
                  rebooted,
                  activeIncidents,
                  room.thermalShutdownActive,
                  isThrottling,
                  room.isBreakerTripped,
                ),
              };
            });
            const rebootedUnit = hardware.find(
              (u) => u.id === task.targetHardwareId,
            );
            const logRes = appendLog(
              logs,
              nextLogId,
              maxLogEntries,
              tick,
              'INFO',
              rebootedUnit?.hostname ?? 'server',
              'Hard reboot complete — memory cleared, node online',
            );
            logs = logRes.logs;
            nextLogId = logRes.nextLogId;
            const fbRes = appendFeedback(
              recentFeedback,
              nextFeedbackId,
              tick,
              'hardware',
              task.targetHardwareId,
              'Reinicio OK',
              'success',
            );
            recentFeedback = fbRes.recentFeedback;
            nextFeedbackId = fbRes.nextFeedbackId;
            break;
          }

          case 'enable_rate_limit': {
            const duration =
              INCIDENTS_BY_ID.inc_traffic_spike.resolution
                .effectDurationTicks ?? 40;
            traffic = {
              ...traffic,
              rateLimitRemainingTicks: duration,
              rateLimitUsedInCycle: true,
            };
            const logRes = appendLog(
              logs,
              nextLogId,
              maxLogEntries,
              tick,
              'INFO',
              'traffic',
              `Rate limiting active for ${duration} ticks`,
            );
            logs = logRes.logs;
            nextLogId = logRes.nextLogId;
            const netUnit = hardware.find((u) => u.category === 'network');
            const fbRes = appendFeedback(
              recentFeedback,
              nextFeedbackId,
              tick,
              netUnit ? 'hardware' : 'room',
              netUnit?.id ?? null,
              'Rate Limit OK',
              'info',
            );
            recentFeedback = fbRes.recentFeedback;
            nextFeedbackId = fbRes.nextFeedbackId;
            break;
          }

          case 'micro_break': {
            const nextBurnout = Math.max(
              BURNOUT_CONFIG.minBurnout,
              engineer.burnout - BURNOUT_CONFIG.microBreakBurnoutReduction,
            );
            const actualDrop = Math.max(0, engineer.burnout - nextBurnout);
            const band = getBurnoutBand(nextBurnout, 0);
            engineer = {
              ...engineer,
              burnout: nextBurnout,
              stateId: band.id,
              microBreakCooldownRemaining:
                BURNOUT_CONFIG.microBreakCooldownTicks,
            };
            const logRes = appendLog(
              logs,
              nextLogId,
              maxLogEntries,
              tick,
              'INFO',
              'engineer',
              `Micro-break complete (burnout reduced to ${nextBurnout.toFixed(1)})`,
            );
            logs = logRes.logs;
            nextLogId = logRes.nextLogId;
            const fbRes = appendFeedback(
              recentFeedback,
              nextFeedbackId,
              tick,
              'desk',
              null,
              actualDrop >= 1
                ? `-${Math.round(actualDrop)}% Estrés`
                : 'Café OK · 0%',
              'success',
            );
            recentFeedback = fbRes.recentFeedback;
            nextFeedbackId = fbRes.nextFeedbackId;
            break;
          }

          case 'resolve_incident': {
            const incident = activeIncidents.find(
              (inc) => inc.id === task.targetIncidentId,
            );
            if (incident && incident.rootCause === null) {
              const def = INCIDENTS_BY_ID[incident.incidentId];

              if (incident.incidentId === 'inc_traffic_spike') {
                // Rate limiting mitigates SLA penalty while spike naturally runs its course
                const duration = def.resolution.effectDurationTicks ?? 40;
                traffic = {
                  ...traffic,
                  rateLimitRemainingTicks: duration,
                  rateLimitUsedInCycle: true,
                };
                const logRes = appendLog(
                  logs,
                  nextLogId,
                  maxLogEntries,
                  tick,
                  'INFO',
                  'traffic',
                  `Rate limiting activated for ${duration} ticks during traffic spike`,
                );
                logs = logRes.logs;
                nextLogId = logRes.nextLogId;
                const netUnit = hardware.find((u) => u.category === 'network');
                const fbRes = appendFeedback(
                  recentFeedback,
                  nextFeedbackId,
                  tick,
                  netUnit ? 'hardware' : 'room',
                  netUnit?.id ?? null,
                  'Pico Mitigado',
                  'info',
                );
                recentFeedback = fbRes.recentFeedback;
                nextFeedbackId = fbRes.nextFeedbackId;
              } else {
                activeIncidents = activeIncidents.filter(
                  (inc) => inc.id !== incident.id,
                );
                incidentCooldowns[incident.incidentId] =
                  def.trigger.cooldownTicks;
                globalIncidentCooldownTicks = Math.max(
                  globalIncidentCooldownTicks,
                  INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
                );

                if (incident.targetHardwareId !== null) {
                  hardware = hardware.map((u) => {
                    if (u.id !== incident.targetHardwareId) return u;
                    const patched: HardwareInstance = {
                      ...u,
                      status: 'ONLINE',
                    };
                    return {
                      ...patched,
                      status: deriveHardwareStatus(
                        patched,
                        activeIncidents,
                        room.thermalShutdownActive,
                        isThrottling,
                        room.isBreakerTripped,
                      ),
                    };
                  });

                  const unit = hardware.find(
                    (u) => u.id === incident.targetHardwareId,
                  );
                  const logRes = appendLog(
                    logs,
                    nextLogId,
                    maxLogEntries,
                    tick,
                    'INFO',
                    unit?.hostname ?? 'hardware',
                    `Resolved ${def.name} (${def.resolution.label})`,
                  );
                  logs = logRes.logs;
                  nextLogId = logRes.nextLogId;
                  const fbRes = appendFeedback(
                    recentFeedback,
                    nextFeedbackId,
                    tick,
                    'hardware',
                    incident.targetHardwareId,
                    'Incidente resuelto',
                    'success',
                  );
                  recentFeedback = fbRes.recentFeedback;
                  nextFeedbackId = fbRes.nextFeedbackId;
                }
              }
            }
            break;
          }
        }

        engineer = {
          ...engineer,
          activeTask: null,
        };
      }
    }
  } else {
    // 3. Passive burnout recovery when idle for >= passiveRecoveryIdleDelayTicks
    const ticksSinceLastAction =
      engineer.lastManualActionTick === null
        ? Infinity
        : tick - engineer.lastManualActionTick;
    if (
      engineer.burnout > BURNOUT_CONFIG.minBurnout &&
      ticksSinceLastAction >= BURNOUT_CONFIG.passiveRecoveryIdleDelayTicks
    ) {
      const nextBurnout = Math.max(
        BURNOUT_CONFIG.minBurnout,
        engineer.burnout - BURNOUT_CONFIG.passiveRecoveryPerTick,
      );
      const band = getBurnoutBand(nextBurnout, 0);
      engineer = {
        ...engineer,
        burnout: nextBurnout,
        stateId: band.id,
      };
    }
  }

  return {
    engineer,
    hardware,
    pendingDeliveries,
    nextEntitySeq,
    activeIncidents,
    incidentCooldowns,
    globalIncidentCooldownTicks,
    room,
    traffic,
    logs,
    nextLogId,
    recentFeedback,
    nextFeedbackId,
    completedInstall,
  };
}
