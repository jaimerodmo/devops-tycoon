import {
  POSTMORTEM_CONFIG,
  POSTMORTEM_TEMPLATES_BY_TRIGGER,
  SLA_CONFIG,
} from '../data/index.ts';
import type {
  PostmortemTakeawayId,
  PostmortemTriggerKind,
} from '../data/index.ts';
import type {
  PostmortemRecord,
  PostmortemsState,
  ResearchState,
} from './types.ts';

export function createInitialPostmortemsState(): PostmortemsState {
  return {
    pending: null,
    history: [],
    resilienceBonus: 0,
    lastGeneratedAtTick: null,
  };
}

/**
 * Queues a Blameless Postmortem when a qualifying major incident or blackout finishes,
 * enforcing single pending record and cooldown so players are never spammed.
 */
export function maybeQueuePostmortem(params: {
  readonly postmortems: PostmortemsState;
  readonly tick: number;
  readonly triggerKind: PostmortemTriggerKind;
  readonly sourceLabel: string;
}): PostmortemsState {
  const { postmortems, tick, triggerKind, sourceLabel } = params;
  if (postmortems.pending !== null) return postmortems;
  if (
    postmortems.lastGeneratedAtTick !== null &&
    tick - postmortems.lastGeneratedAtTick < POSTMORTEM_CONFIG.cooldownTicks
  ) {
    return postmortems;
  }
  const tpl = POSTMORTEM_TEMPLATES_BY_TRIGGER[triggerKind];
  if (!tpl) return postmortems;

  const record: PostmortemRecord = {
    id: `pm_${triggerKind}_${tick}`,
    triggerKind,
    title: tpl.title,
    summary: tpl.summary,
    satiricalQuote: tpl.satiricalQuote,
    sourceLabel,
    createdAtTick: tick,
    chosenTakeawayId: null,
  };

  return {
    ...postmortems,
    pending: record,
    lastGeneratedAtTick: tick,
  };
}

/**
 * Applies the chosen Blameless Postmortem learning takeaway and archives it to history.
 */
export function resolvePostmortemTakeaway(params: {
  readonly postmortems: PostmortemsState;
  readonly postmortemId: string;
  readonly takeawayId: PostmortemTakeawayId;
  readonly research: ResearchState;
  readonly money: number;
  readonly reputation: number;
}): {
  readonly accepted: boolean;
  readonly postmortems: PostmortemsState;
  readonly research: ResearchState;
  readonly money: number;
  readonly reputation: number;
  readonly summary: string;
} {
  const { postmortems, postmortemId, takeawayId } = params;
  if (postmortems.pending === null || postmortems.pending.id !== postmortemId) {
    return {
      accepted: false,
      postmortems,
      research: params.research,
      money: params.money,
      reputation: params.reputation,
      summary: 'No hay un postmortem pendiente con ese identificador.',
    };
  }

  let resilienceBonus = postmortems.resilienceBonus;
  let research = params.research;
  let money = params.money;
  let reputation = params.reputation;
  let summary = '';

  if (takeawayId === 'hardening') {
    resilienceBonus = Math.min(
      POSTMORTEM_CONFIG.maxResilienceBonus,
      Math.round((resilienceBonus + POSTMORTEM_CONFIG.resilienceBonusPerHardening) * 100) /
        100,
    );
    summary = `Arquitectura endurecida: resiliencia total +${Math.round(resilienceBonus * 100)}%.`;
  } else if (takeawayId === 'research_boost') {
    if (research.activeResearch !== null) {
      const nextRem = Math.max(
        1,
        research.activeResearch.remainingTicks - POSTMORTEM_CONFIG.researchBoostTicks,
      );
      research = {
        ...research,
        activeResearch: {
          ...research.activeResearch,
          remainingTicks: nextRem,
        },
      };
      summary = `Wiki I+D actualizada: -${POSTMORTEM_CONFIG.researchBoostTicks}t en investigación activa.`;
    } else {
      money += POSTMORTEM_CONFIG.researchFallbackCredit;
      summary = `Subvención de ingeniería documentada: +$${POSTMORTEM_CONFIG.researchFallbackCredit}.`;
    }
  } else {
    reputation = Math.min(
      SLA_CONFIG.maxReputation,
      reputation + POSTMORTEM_CONFIG.transparencyReputationBonus,
    );
    summary = `Comunicado transparente publicado: +${POSTMORTEM_CONFIG.transparencyReputationBonus} reputación.`;
  }

  const archived: PostmortemRecord = {
    ...postmortems.pending,
    chosenTakeawayId: takeawayId,
  };
  const history = [archived, ...postmortems.history].slice(
    0,
    POSTMORTEM_CONFIG.maxHistoryEntries,
  );

  return {
    accepted: true,
    postmortems: {
      ...postmortems,
      pending: null,
      history,
      resilienceBonus,
    },
    research,
    money,
    reputation,
    summary,
  };
}
