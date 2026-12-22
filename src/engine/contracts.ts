import {
  CLIENT_CONTRACTS,
  CLIENT_TRUST_CONFIG,
  CONTRACTS_BY_ID,
  CONTRACTS_CONFIG,
  SLA_CONFIG,
} from '../data/index.ts';
import type { ContractTemplate, EraId } from '../data/index.ts';
import { appendFeedback, appendLog } from './modifiers.ts';
import type {
  ActiveContract,
  ContractOffer,
  ContractsState,
  LogEntry,
  MaintenanceFeedback,
  Rng,
} from './types.ts';

/**
 * Instantiates a live ActiveContract from a static ContractTemplate.
 */
export function createActiveContractFromTemplate(
  template: ContractTemplate,
  id: string,
  startedAtTick: number,
): ActiveContract {
  return {
    id,
    templateId: template.id,
    archetype: template.archetype,
    clientName: template.clientName,
    demandRps: template.demandRps,
    surgeMultiplier: template.surgeMultiplier,
    surgeDurationTicks: template.surgeDurationTicks,
    surgeIntervalTicks: template.surgeIntervalTicks,
    varianceRatio: template.varianceRatio,
    targetSla: template.targetSla,
    payoutPerTick: template.payoutPerTick,
    completionBonus: template.completionBonus,
    breachPenalty: template.breachPenalty,
    reputationSuccess: template.reputationSuccess,
    reputationFailure: template.reputationFailure,
    isStarterBaseline: template.isStarterBaseline,
    startedAtTick,
    totalTicks: template.durationTicks,
    remainingTicks: template.durationTicks,
    availabilitySum: 0,
    availabilitySamples: 0,
    currentSla: 1.0,
    isSurgeActive: false,
  };
}

/**
 * Generates deterministic client contract offers eligible for the player's current Era & Reputation.
 */
export function rollContractOffers(params: {
  readonly tick: number;
  readonly currentEra: EraId;
  readonly reputation: number;
  readonly activeContracts: readonly ActiveContract[];
  readonly existingOffers?: readonly ContractOffer[];
  readonly clientTrust?: Readonly<Record<string, number>>;
  readonly nextEntitySeq: number;
  readonly rng: Rng;
  readonly targetCount?: number;
}): {
  readonly offers: readonly ContractOffer[];
  readonly nextEntitySeq: number;
} {
  const {
    tick,
    currentEra,
    reputation,
    activeContracts,
    existingOffers = [],
    clientTrust = {},
    rng,
  } = params;
  const targetCount = params.targetCount ?? CONTRACTS_CONFIG.offerBoardSize;
  let nextEntitySeq = params.nextEntitySeq;

  const activeTemplateIds = new Set(activeContracts.map((c) => c.templateId));
  const existingTemplateIds = new Set(existingOffers.map((o) => o.templateId));

  const eligible = CLIENT_CONTRACTS.filter(
    (tpl) =>
      !tpl.isStarterBaseline &&
      tpl.minEra <= currentEra &&
      tpl.minReputation <= reputation &&
      !activeTemplateIds.has(tpl.id) &&
      !existingTemplateIds.has(tpl.id),
  );

  // Fallback pool ignoring reputation gate (still honoring Era) so board never empties in low-rep recovery
  const fallbackPool =
    eligible.length > 0
      ? eligible
      : CLIENT_CONTRACTS.filter(
          (tpl) =>
            !tpl.isStarterBaseline &&
            tpl.minEra <= currentEra &&
            !activeTemplateIds.has(tpl.id) &&
            !existingTemplateIds.has(tpl.id),
        );

  const pool = [...fallbackPool];
  const offers: ContractOffer[] = [...existingOffers];

  while (offers.length < targetCount && pool.length > 0) {
    // Prefer archetype diversity across the board when multiple archetypes are eligible
    const representedArchetypes = new Set(offers.map((o) => o.archetype));
    const diverseCandidates = pool.filter(
      (tpl) => !representedArchetypes.has(tpl.archetype),
    );
    const pickFrom = diverseCandidates.length > 0 ? diverseCandidates : pool;
    const pickIdx = Math.min(
      pickFrom.length - 1,
      Math.max(0, Math.floor(rng() * pickFrom.length)),
    );
    const chosen = pickFrom[pickIdx];
    const poolIdx = pool.findIndex((tpl) => tpl.id === chosen.id);
    if (poolIdx >= 0) {
      pool.splice(poolIdx, 1);
    }

    const trustLevel = Math.max(
      0,
      Math.min(CLIENT_TRUST_CONFIG.maxLevel, Math.floor(clientTrust[chosen.id] ?? 0)),
    );
    const payoutMult = 1 + trustLevel * CLIENT_TRUST_CONFIG.payoutBonusPerLevel;
    const bonusMult =
      1 + trustLevel * CLIENT_TRUST_CONFIG.completionBonusPerLevel;

    offers.push({
      offerId: `offer_${nextEntitySeq++}`,
      templateId: chosen.id,
      archetype: chosen.archetype,
      clientName: chosen.clientName,
      tagline: chosen.tagline,
      demandRps: chosen.demandRps,
      surgeMultiplier: chosen.surgeMultiplier,
      surgeDurationTicks: chosen.surgeDurationTicks,
      surgeIntervalTicks: chosen.surgeIntervalTicks,
      targetSla: chosen.targetSla,
      durationTicks: chosen.durationTicks,
      payoutPerTick: Math.round(chosen.payoutPerTick * payoutMult * 100) / 100,
      completionBonus: Math.round(chosen.completionBonus * bonusMult),
      breachPenalty: chosen.breachPenalty,
      reputationSuccess: chosen.reputationSuccess,
      reputationFailure: chosen.reputationFailure,
      offeredAtTick: tick,
      expiresAtTick: tick + CONTRACTS_CONFIG.offerRefreshTicks,
      clientTrustLevel: trustLevel,
    });
  }

  return { offers, nextEntitySeq };
}

/**
 * Builds the tick-0 ContractsState: active starter SMB retainer + 3 eligible offers.
 */
export function createInitialContractsState(params: {
  readonly tick: number;
  readonly currentEra: EraId;
  readonly reputation: number;
  readonly nextEntitySeq: number;
  readonly rng: Rng;
}): {
  readonly contracts: ContractsState;
  readonly nextEntitySeq: number;
} {
  let nextEntitySeq = params.nextEntitySeq;
  const starterTemplate = CONTRACTS_BY_ID[CONTRACTS_CONFIG.starterContractId];
  const starterContract = createActiveContractFromTemplate(
    starterTemplate,
    `ctr_${nextEntitySeq++}`,
    params.tick,
  );
  const activeContracts: readonly ActiveContract[] = [starterContract];

  const rolled = rollContractOffers({
    tick: params.tick,
    currentEra: params.currentEra,
    reputation: params.reputation,
    activeContracts,
    clientTrust: {},
    nextEntitySeq,
    rng: params.rng,
  });

  return {
    contracts: {
      availableOffers: rolled.offers,
      activeContracts,
      completedCount: 0,
      breachedCount: 0,
      nextOfferRefreshTick: params.tick + CONTRACTS_CONFIG.offerRefreshTicks,
      clientTrust: {},
    },
    nextEntitySeq: rolled.nextEntitySeq,
  };
}

/**
 * Computes total additive RPS demanded by all active contracts on this tick,
 * including scheduled flash-sale surges (E-commerce / Enterprise) and bounded Startup variance.
 */
export function computeContractsDemandStep(params: {
  readonly tick: number;
  readonly activeContracts: readonly ActiveContract[];
  readonly slaTrafficMultiplier?: number;
  readonly rng: Rng;
}): {
  readonly totalContractDemandRps: number;
  readonly updatedContracts: readonly ActiveContract[];
} {
  const { tick, activeContracts, rng } = params;
  const starterDemandMult = params.slaTrafficMultiplier ?? 1.0;
  let totalContractDemandRps = 0;

  const updatedContracts = activeContracts.map((contract) => {
    const elapsed = Math.max(0, tick - contract.startedAtTick);
    let isSurgeActive = false;
    let surgeMult = 1.0;

    if (
      contract.surgeMultiplier > 1.0 &&
      contract.surgeIntervalTicks > 0 &&
      contract.surgeDurationTicks > 0
    ) {
      const cyclePos = elapsed % contract.surgeIntervalTicks;
      // Trigger flash surge in the final surgeDurationTicks of each interval (e.g. ticks 45..59 of each 60t)
      const surgeStart = Math.max(
        0,
        contract.surgeIntervalTicks - contract.surgeDurationTicks,
      );
      if (elapsed > 0 && cyclePos >= surgeStart) {
        isSurgeActive = true;
        surgeMult = contract.surgeMultiplier;
      }
    }

    const varianceMult =
      contract.varianceRatio > 0
        ? 1 + (rng() * 2 - 1) * contract.varianceRatio
        : 1.0;
    const baselineScale = contract.isStarterBaseline ? starterDemandMult : 1.0;
    const contractRps = Math.max(
      0,
      contract.demandRps * surgeMult * varianceMult * baselineScale,
    );
    totalContractDemandRps += contractRps;

    return contract.isSurgeActive === isSurgeActive
      ? contract
      : { ...contract, isSurgeActive };
  });

  return {
    totalContractDemandRps,
    updatedContracts,
  };
}

export interface ContractsSettlementResult {
  readonly contracts: ContractsState;
  readonly tickContractRevenue: number;
  readonly contractBonuses: number;
  readonly contractPenalties: number;
  readonly reputationDelta: number;
  readonly nextEntitySeq: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
}

/**
 * Settles per-tick contract retainers, updates per-contract rolling SLA,
 * handles severe breach cancellations, completion bonuses/penalties, and periodic board refreshes.
 */
export function settleContractsStep(params: {
  readonly tick: number;
  readonly currentEra: EraId;
  readonly reputation: number;
  readonly tickAvailability: number;
  readonly slaTrafficMultiplier?: number;
  readonly slaPenaltyMultiplier?: number;
  readonly contracts: ContractsState;
  readonly nextEntitySeq: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
  readonly rng: Rng;
}): ContractsSettlementResult {
  const { tick, currentEra, tickAvailability, maxLogEntries, rng } = params;
  const starterPayoutScale = Math.max(0.5, params.slaTrafficMultiplier ?? 1.0);
  const slaPenaltyMultiplier = Math.max(0, params.slaPenaltyMultiplier ?? 1.0);

  let nextEntitySeq = params.nextEntitySeq;
  let logs = params.logs;
  let nextLogId = params.nextLogId;
  let recentFeedback = params.recentFeedback;
  let nextFeedbackId = params.nextFeedbackId;

  let tickContractRevenue = 0;
  let contractBonuses = 0;
  let contractPenalties = 0;
  let reputationDelta = 0;
  let completedCount = params.contracts.completedCount;
  let breachedCount = params.contracts.breachedCount;
  const nextClientTrust: Record<string, number> = {
    ...(params.contracts.clientTrust ?? {}),
  };

  const survivingContracts: ActiveContract[] = [];

  for (const contract of params.contracts.activeContracts) {
    // Pay retainer proportional to live tick availability (starter baseline also reflects SLA churn down to 50% floor)
    const payoutScale = contract.isStarterBaseline ? starterPayoutScale : 1.0;
    tickContractRevenue += contract.payoutPerTick * payoutScale * tickAvailability;

    const availabilitySum = contract.availabilitySum + tickAvailability;
    const availabilitySamples = contract.availabilitySamples + 1;
    const currentSla =
      availabilitySamples > 0 ? availabilitySum / availabilitySamples : 1.0;

    if (contract.isStarterBaseline) {
      survivingContracts.push({
        ...contract,
        availabilitySum,
        availabilitySamples,
        currentSla,
      });
      continue;
    }

    const nextRemaining = Math.max(0, contract.remainingTicks - 1);

    // Severe breach early cancellation if SLA crashes well below target after grace window
    const severeFloor = Math.max(
      0,
      contract.targetSla - CONTRACTS_CONFIG.severeBreachMargin,
    );
    if (
      availabilitySamples >= CONTRACTS_CONFIG.severeBreachMinTicks &&
      currentSla < severeFloor
    ) {
      const scaledPenalty = Math.round(
        contract.breachPenalty * slaPenaltyMultiplier,
      );
      breachedCount += 1;
      contractPenalties += scaledPenalty;
      reputationDelta += contract.reputationFailure;
      nextClientTrust[contract.templateId] = Math.max(
        0,
        (nextClientTrust[contract.templateId] ?? 0) - 1,
      );

      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        tick,
        'ERR',
        'contracts',
        `Contrato rescindido por incumplimiento grave: ${contract.clientName} (SLA ${(currentSla * 100).toFixed(1)}% < ${(contract.targetSla * 100).toFixed(1)}%, -$${scaledPenalty}, rep ${contract.reputationFailure})`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;

      const fbRes = appendFeedback(
        recentFeedback,
        nextFeedbackId,
        tick,
        'room',
        null,
        `Incumplido: -$${scaledPenalty}`,
        'warning',
      );
      recentFeedback = fbRes.recentFeedback;
      nextFeedbackId = fbRes.nextFeedbackId;
      continue;
    }

    if (nextRemaining <= 0) {
      const errorBudgetFloor = Math.max(
        0,
        contract.targetSla - CONTRACTS_CONFIG.errorBudgetGraceMargin,
      );
      if (currentSla >= contract.targetSla) {
        completedCount += 1;
        contractBonuses += contract.completionBonus;
        reputationDelta += contract.reputationSuccess;
        nextClientTrust[contract.templateId] = Math.min(
          CLIENT_TRUST_CONFIG.maxLevel,
          (nextClientTrust[contract.templateId] ?? 0) + 1,
        );

        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'ECON',
          'contracts',
          `Contrato completado: ${contract.clientName} (SLA ${(currentSla * 100).toFixed(2)}% >= ${(contract.targetSla * 100).toFixed(1)}%, bono +$${contract.completionBonus}, rep +${contract.reputationSuccess})`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;

        const fbRes = appendFeedback(
          recentFeedback,
          nextFeedbackId,
          tick,
          'room',
          null,
          `+${contract.clientName}: +$${contract.completionBonus}`,
          'success',
        );
        recentFeedback = fbRes.recentFeedback;
        nextFeedbackId = fbRes.nextFeedbackId;
      } else if (currentSla >= errorBudgetFloor) {
        // SRE Error Budget partial fulfillment: within grace margin -> reduced bonus, $0 fine, 0 rep loss
        const partialBonus = Math.round(
          contract.completionBonus * CONTRACTS_CONFIG.partialFulfillmentBonusRatio,
        );
        completedCount += 1;
        contractBonuses += partialBonus;

        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'ECON',
          'contracts',
          `Contrato cerrado en Error Budget: ${contract.clientName} (SLA ${(currentSla * 100).toFixed(2)}%, bono parcial +$${partialBonus}, sin multa)`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;

        const fbRes = appendFeedback(
          recentFeedback,
          nextFeedbackId,
          tick,
          'room',
          null,
          `Error Budget ${contract.clientName}: +$${partialBonus}`,
          'info',
        );
        recentFeedback = fbRes.recentFeedback;
        nextFeedbackId = fbRes.nextFeedbackId;
      } else {
        const scaledPenalty = Math.round(
          contract.breachPenalty * slaPenaltyMultiplier,
        );
        breachedCount += 1;
        contractPenalties += scaledPenalty;
        reputationDelta += contract.reputationFailure;
        nextClientTrust[contract.templateId] = Math.max(
          0,
          (nextClientTrust[contract.templateId] ?? 0) - 1,
        );

        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          'contracts',
          `Contrato cerrado con penalización: ${contract.clientName} (SLA ${(currentSla * 100).toFixed(2)}% < ${(contract.targetSla * 100).toFixed(1)}%, multa -$${scaledPenalty}, rep ${contract.reputationFailure})`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;

        const fbRes = appendFeedback(
          recentFeedback,
          nextFeedbackId,
          tick,
          'room',
          null,
          `Multa SLA: -$${scaledPenalty}`,
          'warning',
        );
        recentFeedback = fbRes.recentFeedback;
        nextFeedbackId = fbRes.nextFeedbackId;
      }
      continue;
    }

    survivingContracts.push({
      ...contract,
      remainingTicks: nextRemaining,
      availabilitySum,
      availabilitySamples,
      currentSla,
    });
  }

  // Refresh offer board periodically or when empty
  let availableOffers = params.contracts.availableOffers;
  let nextOfferRefreshTick = params.contracts.nextOfferRefreshTick;
  const projectedRep = Math.max(
    SLA_CONFIG.minReputation,
    Math.min(SLA_CONFIG.maxReputation, params.reputation + reputationDelta),
  );

  if (tick >= nextOfferRefreshTick || availableOffers.length === 0) {
    const rolled = rollContractOffers({
      tick,
      currentEra,
      reputation: projectedRep,
      activeContracts: survivingContracts,
      clientTrust: nextClientTrust,
      nextEntitySeq,
      rng,
    });
    availableOffers = rolled.offers;
    nextEntitySeq = rolled.nextEntitySeq;
    nextOfferRefreshTick = tick + CONTRACTS_CONFIG.offerRefreshTicks;
  }

  return {
    contracts: {
      availableOffers,
      activeContracts: survivingContracts,
      completedCount,
      breachedCount,
      nextOfferRefreshTick,
      clientTrust: nextClientTrust,
    },
    tickContractRevenue,
    contractBonuses,
    contractPenalties,
    reputationDelta,
    nextEntitySeq,
    logs,
    nextLogId,
    recentFeedback,
    nextFeedbackId,
  };
}
