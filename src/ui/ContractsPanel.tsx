import { useState } from 'react';
import {
  CONTRACTS_CONFIG,
  ROOM_TIERS_BY_TIER,
} from '../data/index.ts';
import type { ContractArchetype } from '../data/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import { ClientPortraitSvg } from './ClientPortraitSvg.tsx';
import './contractsPanel.css';

interface ContractsPanelProps {
  readonly gameState: GameState;
  readonly onDispatch: (action: GameAction) => void;
}

const ARCHETYPE_BADGE_LABEL: Readonly<Record<ContractArchetype, string>> = {
  starter_smb: 'PYME BASE',
  startup: 'STARTUP',
  ecommerce: 'E-COMMERCE',
  fintech: 'FINTECH SLA',
  enterprise_stream: 'ENTERPRISE 4K',
};

export function ContractsPanel({ gameState, onDispatch }: ContractsPanelProps) {
  const [armedTerminateId, setArmedTerminateId] = useState<string | null>(null);
  const { contracts, room, traffic } = gameState;
  const tierConfig = ROOM_TIERS_BY_TIER[room.roomTier];
  const activeCommercial = contracts.activeContracts.filter(
    (c) => !c.isStarterBaseline,
  );
  const slotsFull = activeCommercial.length >= tierConfig.maxActiveContracts;
  const nextRefreshIn = Math.max(
    0,
    contracts.nextOfferRefreshTick - gameState.tick,
  );

  return (
    <section
      className="contracts-panel"
      aria-label="Contratos SLA de clientes"
      data-testid="contracts-panel"
    >
      {/* Portfolio KPI Summary */}
      <div className="contracts-kpi-strip">
        <div className="contracts-kpi-cell">
          <span className="contracts-kpi-label">Contratos</span>
          <strong className="contracts-kpi-val">
            {activeCommercial.length}/{tierConfig.maxActiveContracts}
          </strong>
        </div>
        <div className="contracts-kpi-cell">
          <span className="contracts-kpi-label">Carga SLA</span>
          <strong className="contracts-kpi-val">
            +{Math.round(traffic.contractDemandRps)} RPS
          </strong>
        </div>
        <div className="contracts-kpi-cell">
          <span className="contracts-kpi-label">Éxitos / Fallos</span>
          <strong className="contracts-kpi-val">
            <span className="contracts-good">{contracts.completedCount}</span>/
            <span className="contracts-bad">{contracts.breachedCount}</span>
          </strong>
        </div>
      </div>

      {/* Active Signed Contracts */}
      <div className="contracts-section">
        <div className="contracts-section-head">
          <h4 className="contracts-section-title">CONTRATOS ACTIVOS</h4>
          <span className="contracts-section-meta">{tierConfig.name}</span>
        </div>

        <div className="contracts-list">
          {contracts.activeContracts.map((contract) => {
            const slaPct = contract.currentSla * 100;
            const targetPct = contract.targetSla * 100;
            const slaTone =
              contract.currentSla >= contract.targetSla
                ? 'good'
                : contract.currentSla >= contract.targetSla - 0.03
                  ? 'warn'
                  : 'bad';
            const progressPct =
              contract.totalTicks > 0
                ? Math.max(
                    0,
                    Math.min(
                      100,
                      Math.round(
                        ((contract.totalTicks - contract.remainingTicks) /
                          contract.totalTicks) *
                          100,
                      ),
                    ),
                  )
                : 100;
            const terminationFine = Math.round(
              contract.breachPenalty * CONTRACTS_CONFIG.terminationPenaltyRatio,
            );
            const isArmed = armedTerminateId === contract.id;

            return (
              <article
                key={contract.id}
                className={`contract-card contract-card-active ${contract.isSurgeActive ? 'contract-card-surge' : ''}`}
              >
                <div className="contract-card-top">
                  <ClientPortraitSvg
                    archetype={contract.archetype}
                    clientName={contract.clientName}
                    className="contract-portrait"
                  />
                  <div className="contract-identity">
                    <div className="contract-title-row">
                      <strong className="contract-name">
                        {contract.clientName}
                      </strong>
                      <span
                        className={`contract-arch-badge contract-arch-${contract.archetype}`}
                      >
                        {ARCHETYPE_BADGE_LABEL[contract.archetype]}
                      </span>
                      {(() => {
                        const trust =
                          contract.clientTrustLevel ??
                          contracts.clientTrust?.[contract.templateId] ??
                          0;
                        if (trust < 1) return null;
                        return (
                          <span
                            className="contract-arch-badge"
                            data-testid="contract-vip-badge"
                          >
                            {'★'.repeat(trust)} +{trust * 8}% VIP
                          </span>
                        );
                      })()}
                    </div>
                    <div className="contract-metrics-row">
                      <span>+{contract.demandRps} RPS</span>
                      <span>·</span>
                      <span className="contracts-good">
                        +${contract.payoutPerTick.toFixed(1)}/t
                      </span>
                      <span>·</span>
                      <span>
                        {contract.isStarterBaseline
                          ? '∞ Base'
                          : `${contract.remainingTicks}t`}
                      </span>
                    </div>
                    {contract.isSurgeActive ? (
                      <span className="contract-surge-pill">
                        🔥 PICO x{contract.surgeMultiplier.toFixed(2)} ACTIVO
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* SLA Meter */}
                <div className="contract-sla-block">
                  <div className="contract-sla-labels">
                    <span>
                      SLA actual:{' '}
                      <strong className={`contracts-${slaTone}`}>
                        {slaPct.toFixed(2)}%
                      </strong>
                    </span>
                    <span>Meta ≥ {targetPct.toFixed(1)}%</span>
                  </div>
                  <div className="contract-bar-track">
                    <div
                      className={`contract-bar-fill contract-bar-${slaTone}`}
                      style={{ width: `${Math.min(100, Math.max(0, slaPct))}%` }}
                    />
                  </div>
                </div>

                {!contract.isStarterBaseline ? (
                  <div className="contract-active-footer">
                    <div className="contract-time-wrap">
                      <span className="contract-bonus-text">
                        Bono +${contract.completionBonus} · Multa -$
                        {contract.breachPenalty}
                      </span>
                      <div className="contract-time-track">
                        <div
                          className="contract-time-fill"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`contract-btn contract-btn-terminate ${isArmed ? 'contract-btn-armed' : ''}`}
                      onClick={() => {
                        if (isArmed) {
                          onDispatch({
                            type: 'TERMINATE_CONTRACT',
                            contractId: contract.id,
                          });
                          setArmedTerminateId(null);
                        } else {
                          setArmedTerminateId(contract.id);
                        }
                      }}
                    >
                      {isArmed
                        ? `¿Rescindir (-$${terminationFine})?`
                        : 'Rescindir'}
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>

      {/* Offer Board */}
      <div className="contracts-section">
        <div className="contracts-section-head">
          <h4 className="contracts-section-title">TABLÓN DE OFERTAS</h4>
          <span className="contracts-section-meta">
            Rotación en {nextRefreshIn}t
          </span>
        </div>

        {contracts.availableOffers.length === 0 ? (
          <p className="contracts-empty">
            Sin ofertas disponibles ahora. Próxima ronda comercial en{' '}
            {nextRefreshIn} ticks.
          </p>
        ) : (
          <div className="contracts-list">
            {contracts.availableOffers.map((offer) => {
              const hasSurge = offer.surgeMultiplier > 1.01;
              const offerTrust =
                offer.clientTrustLevel ??
                contracts.clientTrust?.[offer.templateId] ??
                0;
              return (
                <article
                  key={offer.offerId}
                  className="contract-card contract-card-offer"
                >
                  <div className="contract-card-top">
                    <ClientPortraitSvg
                      archetype={offer.archetype}
                      clientName={offer.clientName}
                      className="contract-portrait"
                    />
                    <div className="contract-identity">
                      <div className="contract-title-row">
                        <strong className="contract-name">
                          {offer.clientName}
                        </strong>
                        <span
                          className={`contract-arch-badge contract-arch-${offer.archetype}`}
                        >
                          {ARCHETYPE_BADGE_LABEL[offer.archetype]}
                        </span>
                        {offerTrust >= 1 ? (
                          <span
                            className="contract-arch-badge"
                            data-testid="offer-vip-badge"
                          >
                            {'★'.repeat(offerTrust)} +{offerTrust * 8}% VIP
                          </span>
                        ) : null}
                      </div>
                      <p className="contract-tagline">“{offer.tagline}”</p>
                    </div>
                  </div>

                  <div className="contract-spec-grid">
                    <span>
                      📈 <strong>+{offer.demandRps} RPS</strong>
                      {hasSurge
                        ? ` (pico x${offer.surgeMultiplier.toFixed(2)})`
                        : ''}
                    </span>
                    <span>
                      🎯 SLA{' '}
                      <strong>{(offer.targetSla * 100).toFixed(1)}%</strong>
                    </span>
                    <span className="contracts-good">
                      💵 +${offer.payoutPerTick.toFixed(1)}/t · Bono +$
                      {offer.completionBonus}
                    </span>
                    <span className="contracts-bad">
                      ⚠ Multa -${offer.breachPenalty} · {offer.durationTicks}t
                    </span>
                  </div>

                  <div className="contract-actions-row">
                    <button
                      type="button"
                      className="contract-btn contract-btn-accept"
                      disabled={slotsFull}
                      onClick={() =>
                        onDispatch({
                          type: 'ACCEPT_CONTRACT',
                          offerId: offer.offerId,
                        })
                      }
                    >
                      {slotsFull
                        ? `Lleno (${activeCommercial.length}/${tierConfig.maxActiveContracts})`
                        : '✍️ Firmar Contrato'}
                    </button>
                    <button
                      type="button"
                      className="contract-btn contract-btn-decline"
                      onClick={() =>
                        onDispatch({
                          type: 'DECLINE_CONTRACT',
                          offerId: offer.offerId,
                        })
                      }
                    >
                      Rechazar
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
