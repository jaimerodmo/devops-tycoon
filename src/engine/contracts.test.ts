import { describe, expect, it } from 'vitest';
import {
  CONTRACTS_BY_ID,
  CONTRACTS_CONFIG,
  ROOM_TIERS_BY_TIER,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { ActiveContract, ContractOffer, GameState } from './index.ts';

const QUIET_RNG = () => 0.9999;
const NEUTRAL_RNG = () => 0.5;

function makeWellProvisionedState(overrides?: Partial<GameState>): GameState {
  const base = createInitialState({ seed: 101, initialBudget: 30000 });
  const srv = base.hardware.find((h) => h.category === 'compute')!;
  const tor = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
  const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;

  return {
    ...base,
    sla: {
      ...base.sla,
      reputation: 75,
      rollingSla: 1.0,
    },
    hardware: [
      fw,
      { ...fw, id: 'hw_fw_2', hostname: 'fw-edge-02' },
      { ...tor, hardwareId: 'hw_switch_gigabit' as const },
      { ...srv, id: 'hw_2u_1', hardwareId: 'hw_rack_2u_ent' as const },
      { ...srv, id: 'hw_2u_2', hardwareId: 'hw_rack_2u_ent' as const },
    ],
    research: {
      ...base.research,
      completedTechIds: [
        'tech_bash_logrotate',
        'tech_gigabit_networking',
        'tech_enterprise_hardware',
      ],
    },
    ...overrides,
  };
}

describe('Phase 1 Client Contracts & SLA System', () => {
  it('initializes with permanent starter SMB retainer and 3 eligible Era 1 offers', () => {
    const state = createInitialState({ seed: 42 });

    expect(state.contracts.activeContracts).toHaveLength(1);
    const starter = state.contracts.activeContracts[0];
    expect(starter.templateId).toBe(CONTRACTS_CONFIG.starterContractId);
    expect(starter.isStarterBaseline).toBe(true);
    expect(starter.demandRps).toBe(CONTRACTS_BY_ID.ctr_starter_smb.demandRps);
    expect(starter.payoutPerTick).toBe(
      CONTRACTS_BY_ID.ctr_starter_smb.payoutPerTick,
    );

    expect(state.contracts.availableOffers).toHaveLength(
      CONTRACTS_CONFIG.offerBoardSize,
    );
    // Era 1 offers must not include Era 2 enterprise_stream contracts or high-rep Fintech at rep 50
    for (const offer of state.contracts.availableOffers) {
      const tpl = CONTRACTS_BY_ID[offer.templateId];
      expect(tpl.minEra).toBeLessThanOrEqual(1);
      expect(tpl.minReputation).toBeLessThanOrEqual(state.sla.reputation);
    }

    // Starter baseline cannot be terminated
    const rejectStarterTerm = applyAction(state, {
      type: 'TERMINATE_CONTRACT',
      contractId: starter.id,
    });
    expect(rejectStarterTerm.lastActionResult?.accepted).toBe(false);
    expect(rejectStarterTerm.contracts.activeContracts).toHaveLength(1);
  });

  it('supports ACCEPT_CONTRACT, DECLINE_CONTRACT, TERMINATE_CONTRACT (50% clause), and enforces roomTier active contract caps', () => {
    let state = makeWellProvisionedState();
    const era1Max = ROOM_TIERS_BY_TIER[1].maxActiveContracts; // 2
    expect(era1Max).toBe(2);

    // Decline first offer -> removed from board
    const declinedOfferId = state.contracts.availableOffers[0].offerId;
    state = applyAction(state, {
      type: 'DECLINE_CONTRACT',
      offerId: declinedOfferId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(
      state.contracts.availableOffers.some((o) => o.offerId === declinedOfferId),
    ).toBe(false);

    // Inject 3 synthetic offers to test Era 1 cap (2) and Era 2 expansion (3)
    const makeOffer = (
      offerId: string,
      templateId: 'ctr_patatacloud' | 'ctr_nubelocal' | 'ctr_kebabdelivery',
    ): ContractOffer => {
      const tpl = CONTRACTS_BY_ID[templateId];
      return {
        offerId,
        templateId,
        archetype: tpl.archetype,
        clientName: tpl.clientName,
        tagline: tpl.tagline,
        demandRps: tpl.demandRps,
        surgeMultiplier: tpl.surgeMultiplier,
        surgeDurationTicks: tpl.surgeDurationTicks,
        surgeIntervalTicks: tpl.surgeIntervalTicks,
        targetSla: tpl.targetSla,
        durationTicks: tpl.durationTicks,
        payoutPerTick: tpl.payoutPerTick,
        completionBonus: tpl.completionBonus,
        breachPenalty: tpl.breachPenalty,
        reputationSuccess: tpl.reputationSuccess,
        reputationFailure: tpl.reputationFailure,
        offeredAtTick: 0,
        expiresAtTick: 60,
      };
    };

    state = {
      ...state,
      contracts: {
        ...state.contracts,
        availableOffers: [
          makeOffer('off_a', 'ctr_patatacloud'),
          makeOffer('off_b', 'ctr_nubelocal'),
          makeOffer('off_c', 'ctr_kebabdelivery'),
        ],
      },
    };

    state = applyAction(state, { type: 'ACCEPT_CONTRACT', offerId: 'off_a' });
    expect(state.lastActionResult?.accepted).toBe(true);
    state = applyAction(state, { type: 'ACCEPT_CONTRACT', offerId: 'off_b' });
    expect(state.lastActionResult?.accepted).toBe(true);
    // 2 non-starter active contracts + 1 starter baseline = 3 total
    expect(
      state.contracts.activeContracts.filter((c) => !c.isStarterBaseline),
    ).toHaveLength(2);

    // 3rd non-starter rejected in roomTier 1
    const capped = applyAction(state, {
      type: 'ACCEPT_CONTRACT',
      offerId: 'off_c',
    });
    expect(capped.lastActionResult?.accepted).toBe(false);

    // Upgrading roomTier to 2 raises active contract cap to 3
    const tier2State: GameState = {
      ...state,
      currentEra: 2,
      room: { ...state.room, roomTier: 2 },
    };
    const acceptedInTier2 = applyAction(tier2State, {
      type: 'ACCEPT_CONTRACT',
      offerId: 'off_c',
    });
    expect(acceptedInTier2.lastActionResult?.accepted).toBe(true);
    expect(
      acceptedInTier2.contracts.activeContracts.filter(
        (c) => !c.isStarterBaseline,
      ),
    ).toHaveLength(3);

    // Early TERMINATE_CONTRACT charges 50% of breachPenalty and frees the slot
    const targetContract = acceptedInTier2.contracts.activeContracts.find(
      (c) => c.templateId === 'ctr_patatacloud',
    )!;
    const moneyBefore = acceptedInTier2.money;
    const afterTerm = applyAction(acceptedInTier2, {
      type: 'TERMINATE_CONTRACT',
      contractId: targetContract.id,
    });
    expect(afterTerm.lastActionResult?.accepted).toBe(true);
    expect(afterTerm.money).toBeCloseTo(
      moneyBefore -
        Math.round(
          targetContract.breachPenalty *
            CONTRACTS_CONFIG.terminationPenaltyRatio,
        ),
      6,
    );
    expect(
      afterTerm.contracts.activeContracts.some(
        (c) => c.id === targetContract.id,
      ),
    ).toBe(false);
  });

  it('triggers scheduled E-commerce flash surges (1.75x for 15t every 60t) and raises contractDemandRps', () => {
    const ecom = CONTRACTS_BY_ID.ctr_zapaflash;
    let state = makeWellProvisionedState();
    const activeEcom: ActiveContract = {
      id: 'ctr_ecom_1',
      templateId: ecom.id,
      archetype: ecom.archetype,
      clientName: ecom.clientName,
      demandRps: ecom.demandRps, // 60 RPS
      surgeMultiplier: ecom.surgeMultiplier, // 1.75x
      surgeDurationTicks: ecom.surgeDurationTicks, // 15t
      surgeIntervalTicks: ecom.surgeIntervalTicks, // 60t
      varianceRatio: ecom.varianceRatio,
      targetSla: ecom.targetSla,
      payoutPerTick: ecom.payoutPerTick,
      completionBonus: ecom.completionBonus,
      breachPenalty: ecom.breachPenalty,
      reputationSuccess: ecom.reputationSuccess,
      reputationFailure: ecom.reputationFailure,
      isStarterBaseline: false,
      startedAtTick: 0,
      totalTicks: ecom.durationTicks,
      remainingTicks: ecom.durationTicks,
      availabilitySum: 0,
      availabilitySamples: 0,
      currentSla: 1.0,
      isSurgeActive: false,
    };

    state = {
      ...state,
      contracts: {
        ...state.contracts,
        activeContracts: [...state.contracts.activeContracts, activeEcom],
      },
    };

    // Tick 10: off-surge (15 starter + 60 ecom = 75 RPS)
    const normalStep = stepTick({ ...state, tick: 9 }, NEUTRAL_RNG);
    const ecomNormal = normalStep.contracts.activeContracts.find(
      (c) => c.id === 'ctr_ecom_1',
    )!;
    expect(ecomNormal.isSurgeActive).toBe(false);
    expect(normalStep.traffic.contractDemandRps).toBeCloseTo(15 + 60, 5);

    // Tick 50: inside [45..59] surge window (15 starter + 60 * 1.75 = 120 RPS)
    const surgeStep = stepTick({ ...state, tick: 49 }, NEUTRAL_RNG);
    const ecomSurge = surgeStep.contracts.activeContracts.find(
      (c) => c.id === 'ctr_ecom_1',
    )!;
    expect(ecomSurge.isSurgeActive).toBe(true);
    expect(surgeStep.traffic.contractDemandRps).toBeCloseTo(15 + 60 * 1.75, 5);
  });

  it('pays completion bonus & reputation gain when contract finishes at or above targetSla', () => {
    const startup = CONTRACTS_BY_ID.ctr_patatacloud;
    const base = makeWellProvisionedState();
    const almostDone: ActiveContract = {
      id: 'ctr_win',
      templateId: startup.id,
      archetype: startup.archetype,
      clientName: startup.clientName,
      demandRps: startup.demandRps,
      surgeMultiplier: startup.surgeMultiplier,
      surgeDurationTicks: startup.surgeDurationTicks,
      surgeIntervalTicks: startup.surgeIntervalTicks,
      varianceRatio: 0,
      targetSla: startup.targetSla,
      payoutPerTick: startup.payoutPerTick,
      completionBonus: startup.completionBonus,
      breachPenalty: startup.breachPenalty,
      reputationSuccess: startup.reputationSuccess,
      reputationFailure: startup.reputationFailure,
      isStarterBaseline: false,
      startedAtTick: 0,
      totalTicks: 60,
      remainingTicks: 1,
      availabilitySum: 59,
      availabilitySamples: 59,
      currentSla: 1.0,
      isSurgeActive: false,
    };

    const state: GameState = {
      ...base,
      sla: { ...base.sla, reputation: 70 },
      contracts: {
        ...base.contracts,
        activeContracts: [...base.contracts.activeContracts, almostDone],
      },
    };

    const next = stepTick(state, QUIET_RNG);
    expect(next.contracts.completedCount).toBe(1);
    expect(next.contracts.breachedCount).toBe(0);
    expect(next.contracts.activeContracts.some((c) => c.id === 'ctr_win')).toBe(
      false,
    );
    expect(next.economy.lastTickContractBonuses).toBe(startup.completionBonus);
    expect(next.economy.lastTickContractPenalties).toBe(0);
    expect(next.sla.reputation).toBe(70 + startup.reputationSuccess);
  });

  it('applies SRE Error Budget partial fulfillment within grace margin, full breach penalty below it, and early severe-breach cancellation', () => {
    const fintech = CONTRACTS_BY_ID.ctr_bancabit;
    const base = {
      ...makeWellProvisionedState(),
      difficulty: 'hardcore' as const,
    };

    // 1a. Within SRE Error Budget grace margin (98% vs 99.5% target, margin 2.5%) -> partial completion, $0 fine, 0 rep loss
    const partialOnFinish: ActiveContract = {
      id: 'ctr_partial',
      templateId: fintech.id,
      archetype: fintech.archetype,
      clientName: fintech.clientName,
      demandRps: fintech.demandRps,
      surgeMultiplier: 1,
      surgeDurationTicks: 0,
      surgeIntervalTicks: 0,
      varianceRatio: 0,
      targetSla: fintech.targetSla, // 0.995
      payoutPerTick: fintech.payoutPerTick,
      completionBonus: fintech.completionBonus,
      breachPenalty: fintech.breachPenalty,
      reputationSuccess: fintech.reputationSuccess,
      reputationFailure: fintech.reputationFailure,
      isStarterBaseline: false,
      startedAtTick: 0,
      totalTicks: 100,
      remainingTicks: 1,
      availabilitySum: 97.0,
      availabilitySamples: 99,
      currentSla: 97 / 99,
      isSurgeActive: false,
    };

    const afterPartial = stepTick(
      {
        ...base,
        sla: { ...base.sla, reputation: 75 },
        contracts: {
          ...base.contracts,
          activeContracts: [...base.contracts.activeContracts, partialOnFinish],
        },
      },
      QUIET_RNG,
    );
    expect(afterPartial.contracts.completedCount).toBe(1);
    expect(afterPartial.contracts.breachedCount).toBe(0);
    expect(afterPartial.economy.lastTickContractPenalties).toBe(0);
    expect(afterPartial.economy.lastTickContractBonuses).toBe(
      Math.round(fintech.completionBonus * CONTRACTS_CONFIG.partialFulfillmentBonusRatio),
    );
    expect(afterPartial.sla.reputation).toBe(75);

    // 1b. Completion miss beyond Error Budget (SLA 94% < 99.5% - 2.5%) -> breach penalty
    const missedOnFinish: ActiveContract = {
      ...partialOnFinish,
      id: 'ctr_miss',
      availabilitySum: 93.0,
      availabilitySamples: 99,
      currentSla: 93 / 99,
    };

    const afterMiss = stepTick(
      {
        ...base,
        sla: { ...base.sla, reputation: 75 },
        contracts: {
          ...base.contracts,
          activeContracts: [...base.contracts.activeContracts, missedOnFinish],
        },
      },
      QUIET_RNG,
    );
    expect(afterMiss.contracts.breachedCount).toBe(1);
    expect(afterMiss.economy.lastTickContractPenalties).toBe(
      fintech.breachPenalty,
    );
    expect(afterMiss.sla.reputation).toBe(75 + fintech.reputationFailure);

    // 2. Severe early breach (samples >= severeBreachMinTicks, currentSla < targetSla - severeBreachMargin)
    const severelyBreached: ActiveContract = {
      ...missedOnFinish,
      id: 'ctr_severe',
      remainingTicks: 200,
      availabilitySum: 20.0,
      availabilitySamples: CONTRACTS_CONFIG.severeBreachMinTicks - 1,
      currentSla: 20 / (CONTRACTS_CONFIG.severeBreachMinTicks - 1),
    };

    // Power off compute so tick availability is 0%
    const afterSevere = stepTick(
      {
        ...base,
        sla: { ...base.sla, reputation: 75 },
        hardware: base.hardware.map((u) =>
          u.category === 'compute'
            ? { ...u, isPoweredOn: false, status: 'OFFLINE_MANUAL' as const }
            : u,
        ),
        contracts: {
          ...base.contracts,
          activeContracts: [
            ...base.contracts.activeContracts,
            severelyBreached,
          ],
        },
      },
      QUIET_RNG,
    );
    expect(afterSevere.contracts.breachedCount).toBe(1);
    expect(
      afterSevere.contracts.activeContracts.some((c) => c.id === 'ctr_severe'),
    ).toBe(false);
    expect(afterSevere.economy.lastTickContractPenalties).toBe(
      fintech.breachPenalty,
    );
    expect(afterSevere.sla.reputation).toBe(75 + fintech.reputationFailure);
  });

  it('refreshes offer board periodically and surfaces Era 2 Enterprise Stream offers once currentEra >= 2', () => {
    let state = makeWellProvisionedState({
      currentEra: 2,
      tick: CONTRACTS_CONFIG.offerRefreshTicks - 1,
      sla: { ...makeWellProvisionedState().sla, reputation: 85 },
    });
    state = {
      ...state,
      room: { ...state.room, roomTier: 2 },
      contracts: {
        ...state.contracts,
        availableOffers: [],
        nextOfferRefreshTick: CONTRACTS_CONFIG.offerRefreshTicks,
      },
    };

    let sawEnterprise = false;
    for (let i = 0; i < 10; i++) {
      const refreshed = stepTick({
        ...state,
        rngState: (state.rngState + i * 7919) >>> 0,
      });
      expect(refreshed.contracts.availableOffers).toHaveLength(
        CONTRACTS_CONFIG.offerBoardSize,
      );
      if (
        refreshed.contracts.availableOffers.some(
          (o) => o.archetype === 'enterprise_stream',
        )
      ) {
        sawEnterprise = true;
        break;
      }
    }
    expect(sawEnterprise).toBe(true);
  });
});
