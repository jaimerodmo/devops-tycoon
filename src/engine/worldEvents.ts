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
  UpcomingWorldEventPreview,
  WorldEventHistoryEntry,
} from './types.ts';

/**
 * Deterministically pre-rolls the next non-repeating World Event so El Diario del Silicio
 * can publish an actionable forecast ~15-20 ticks before market prices or tariffs shift.
 */
export function rollUpcomingWorldEvent(
  excludeId: ActiveWorldEvent['id'],
  rng: Rng,
): UpcomingWorldEventPreview {
  const candidates = WORLD_EVENTS.filter((evt) => evt.id !== excludeId);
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

  return {
    id: nextDef.id,
    headline: nextDef.headline,
    electricityMultiplier: nextDef.electricityMultiplier,
    hardwarePriceMultiplier: nextDef.hardwarePriceMultiplier,
    ...(nextDef.trafficMultiplier !== undefined
      ? { trafficMultiplier: nextDef.trafficMultiplier }
      : {}),
    durationTicks,
  };
}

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
  readonly upcomingWorldEvent: UpcomingWorldEventPreview | null;
  readonly worldEventHistory: readonly WorldEventHistoryEntry[];
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Advances the active World Event countdown by 1 tick.
 * Pre-rolls upcomingWorldEvent once <= 20 ticks remain so players can prepare ahead of spikes.
 * When remainingTicks reaches 0, archives the finished event into bounded history and activates
 * the queued edition (or rolls a fresh non-repeating event).
 */
export function stepWorldEvent(params: {
  readonly tick: number;
  readonly activeWorldEvent: ActiveWorldEvent;
  readonly upcomingWorldEvent?: UpcomingWorldEventPreview | null;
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
  let upcomingWorldEvent = params.upcomingWorldEvent ?? null;

  const nextRemaining = activeWorldEvent.remainingTicks - 1;
  if (nextRemaining > 0) {
    if (nextRemaining <= 20 && upcomingWorldEvent === null) {
      upcomingWorldEvent = rollUpcomingWorldEvent(activeWorldEvent.id, rng);
    }
    return {
      activeWorldEvent: {
        ...activeWorldEvent,
        remainingTicks: nextRemaining,
      },
      upcomingWorldEvent,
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

  // Use queued forecast edition if available, else roll a new non-repeating event
  const queued =
    upcomingWorldEvent && upcomingWorldEvent.id !== activeWorldEvent.id
      ? upcomingWorldEvent
      : rollUpcomingWorldEvent(activeWorldEvent.id, rng);
  const nextDef = WORLD_EVENTS_BY_ID[queued.id] ?? WORLD_EVENTS[0];
  const durationTicks = queued.durationTicks;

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
    upcomingWorldEvent: null,
    worldEventHistory: nextHistory,
    logs,
    nextLogId,
  };
}
