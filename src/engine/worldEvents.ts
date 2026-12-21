import {
  WORLD_EVENTS,
  WORLD_EVENTS_BY_ID,
  WORLD_EVENTS_CONFIG,
} from '../data/index.ts';
import type { ElectricityTariffPeriod } from '../data/index.ts';
import { appendLog } from './modifiers.ts';
import type {
  ActiveWorldEvent,
  LogEntry,
  Rng,
  WorldEventHistoryEntry,
} from './types.ts';

/**
 * Creates the initial calm World Event active at tick 0.
 */
export function createInitialWorldEvent(): ActiveWorldEvent {
  const def =
    WORLD_EVENTS_BY_ID[WORLD_EVENTS_CONFIG.initialEventId] ?? WORLD_EVENTS[0];
  return {
    id: def.id,
    headline: def.headline,
    subheadline: def.subheadline,
    illustrationKey: def.illustrationKey,
    electricityMultiplier: def.electricityMultiplier,
    hardwarePriceMultiplier: def.hardwarePriceMultiplier,
    ...(def.trafficMultiplier !== undefined
      ? { trafficMultiplier: def.trafficMultiplier }
      : {}),
    remainingTicks: WORLD_EVENTS_CONFIG.initialDurationTicks,
    totalTicks: WORLD_EVENTS_CONFIG.initialDurationTicks,
  };
}

/**
 * Computes the effective shop purchase cost for a hardware item or rack cabinet
 * under the currently active World Event's hardwarePriceMultiplier.
 */
export function getEffectiveHardwarePrice(
  basePurchaseCost: number,
  activeWorldEvent?: Pick<ActiveWorldEvent, 'hardwarePriceMultiplier'>,
): number {
  const multiplier = activeWorldEvent?.hardwarePriceMultiplier ?? 1.0;
  return Math.max(1, Math.round(basePurchaseCost * multiplier));
}

/**
 * Derives a legacy UI tariff classification badge from the active World Event electricity multiplier.
 */
export function deriveTariffPeriodFromMultiplier(
  electricityMultiplier: number,
): ElectricityTariffPeriod {
  if (electricityMultiplier <= 0.85) {
    return 'TARIFF_VALLEY';
  }
  if (electricityMultiplier >= 1.35) {
    return 'TARIFF_PEAK';
  }
  return 'TARIFF_FLAT';
}

export interface WorldEventStepResult {
  readonly activeWorldEvent: ActiveWorldEvent;
  readonly worldEventHistory: readonly WorldEventHistoryEntry[];
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Advances the active World Event countdown by 1 tick.
 * When remainingTicks reaches 0, archives the finished event into bounded history
 * and rolls a new non-repeating event lasting between 45 and 75 ticks using the deterministic PRNG.
 */
export function stepWorldEvent(params: {
  readonly tick: number;
  readonly activeWorldEvent: ActiveWorldEvent;
  readonly worldEventHistory: readonly WorldEventHistoryEntry[];
  readonly rng: Rng;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
}): WorldEventStepResult {
  const {
    tick,
    activeWorldEvent,
    worldEventHistory,
    rng,
    maxLogEntries,
  } = params;
  let logs = params.logs;
  let nextLogId = params.nextLogId;

  const nextRemaining = activeWorldEvent.remainingTicks - 1;
  if (nextRemaining > 0) {
    return {
      activeWorldEvent: {
        ...activeWorldEvent,
        remainingTicks: nextRemaining,
      },
      worldEventHistory,
      logs,
      nextLogId,
    };
  }

  // Archive finished event
  const finishedEntry: WorldEventHistoryEntry = {
    id: activeWorldEvent.id,
    headline: activeWorldEvent.headline,
    subheadline: activeWorldEvent.subheadline,
    illustrationKey: activeWorldEvent.illustrationKey,
    electricityMultiplier: activeWorldEvent.electricityMultiplier,
    hardwarePriceMultiplier: activeWorldEvent.hardwarePriceMultiplier,
    ...(activeWorldEvent.trafficMultiplier !== undefined
      ? { trafficMultiplier: activeWorldEvent.trafficMultiplier }
      : {}),
    startedAtTick: Math.max(0, tick - activeWorldEvent.totalTicks),
    endedAtTick: tick,
    totalTicks: activeWorldEvent.totalTicks,
  };
  const nextHistory = [...worldEventHistory, finishedEntry].slice(
    -WORLD_EVENTS_CONFIG.maxHistoryEntries,
  );

  // Select a new event strictly different from the previous one
  const candidates = WORLD_EVENTS.filter(
    (evt) => evt.id !== activeWorldEvent.id,
  );
  const pool = candidates.length > 0 ? candidates : WORLD_EVENTS;
  const pickIdx = Math.min(
    pool.length - 1,
    Math.max(0, Math.floor(rng() * pool.length)),
  );
  const nextDef = pool[pickIdx];

  const minDur = WORLD_EVENTS_CONFIG.minDurationTicks;
  const maxDur = Math.max(minDur, WORLD_EVENTS_CONFIG.maxDurationTicks);
  const durationTicks =
    minDur + Math.min(maxDur - minDur, Math.floor(rng() * (maxDur - minDur + 1)));

  const nextEvent: ActiveWorldEvent = {
    id: nextDef.id,
    headline: nextDef.headline,
    subheadline: nextDef.subheadline,
    illustrationKey: nextDef.illustrationKey,
    electricityMultiplier: nextDef.electricityMultiplier,
    hardwarePriceMultiplier: nextDef.hardwarePriceMultiplier,
    ...(nextDef.trafficMultiplier !== undefined
      ? { trafficMultiplier: nextDef.trafficMultiplier }
      : {}),
    remainingTicks: durationTicks,
    totalTicks: durationTicks,
  };

  const logRes = appendLog(
    logs,
    nextLogId,
    maxLogEntries,
    tick,
    'INFO',
    'news',
    `📰 ${nextEvent.headline} (Luz ${nextEvent.electricityMultiplier.toFixed(2)}x · Tienda ${nextEvent.hardwarePriceMultiplier.toFixed(2)}x · ${durationTicks}t)`,
  );
  logs = logRes.logs;
  nextLogId = logRes.nextLogId;

  return {
    activeWorldEvent: nextEvent,
    worldEventHistory: nextHistory,
    logs,
    nextLogId,
  };
}
